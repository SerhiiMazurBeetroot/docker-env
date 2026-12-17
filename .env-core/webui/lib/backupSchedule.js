// Scheduled database backups: on by default. The Web UI server runs them, since it is the
// process that is up whenever Docker runs (nginx-webui has restart: always). Settings are
// shared with the terminal (sh/core/backup_schedule.sh, same file, same defaults):
//   data/backup-schedule.json   {"enabled": true, "everyHours": 6, "keep": 8}
//
// Every few minutes the server looks at each site with a database: when its database
// container runs and its newest dump-…-scheduled.sql is older than the interval, it runs
// `db scheduled-backup <domain>` (database_scheduled_backup). Sites go one after another.
// The due time comes from the files' modified times, so a restart loses nothing; an
// unchanged database moves the newest copy's time to now instead of writing a new file.
import fs from "fs";
import path from "path";
import { isScheduledDumpName } from "../app/lib/dumps.js";
import { siteForContainer } from "./crashes.js";
import { recordDiagnostic } from "./diagnostics.js";
import { dockerCapture } from "./docker.js";
import { readInstanceSites } from "./listSnapshot.js";
import { dataDir } from "./paths.js";
import { siteDumpDir } from "./siteFiles.js";
import { markSnapshotDirty } from "./cli/cache.js";
import { runCli, stripUrlMarker } from "./cli/run.js";
import { failureLine, locks, recordLastAction } from "./cli/shared.js";
import { taskDropped, taskFinished, taskOutput, taskStarted } from "./cli/tasks.js";

export const BACKUP_SCHEDULE_DEFAULTS = Object.freeze({ enabled: true, everyHours: 6, keep: 8 });
export const BACKUP_SCHEDULE_HOURS = Object.freeze([1, 3, 6, 12, 24]);
export const BACKUP_SCHEDULE_KEEP_MAX = 50;

const HOUR_MS = 60 * 60 * 1000;
const TICK_MS = 5 * 60 * 1000;
// The first look after the server starts: soon, but not while it is still warming up.
const FIRST_TICK_MS = 60 * 1000;
const BACKUP_TIMEOUT_MS = 30 * 60 * 1000;
// The database container is <domain>-mysql or <domain>-postgres (sh/project/setup/set_vars.sh).
// Exact names: <domain>-phpmyadmin is not a database.
const DB_SERVICES = new Set(["mysql", "postgres"]);

export function backupScheduleFile(root = dataDir()) {
	return path.join(root, "backup-schedule.json");
}

function validHours(value) {
	return BACKUP_SCHEDULE_HOURS.includes(value);
}

function validKeep(value) {
	return Number.isInteger(value) && value >= 1 && value <= BACKUP_SCHEDULE_KEEP_MAX;
}

// The saved settings, each value falling back to its default when missing or not valid
// (the same rules as backup_schedule_get).
export function normalizeBackupSchedule(raw) {
	const data = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
	return {
		enabled: typeof data.enabled === "boolean" ? data.enabled : BACKUP_SCHEDULE_DEFAULTS.enabled,
		everyHours: validHours(data.everyHours) ? data.everyHours : BACKUP_SCHEDULE_DEFAULTS.everyHours,
		keep: validKeep(data.keep) ? data.keep : BACKUP_SCHEDULE_DEFAULTS.keep,
	};
}

function readRaw(root) {
	try {
		return JSON.parse(fs.readFileSync(backupScheduleFile(root), "utf8"));
	} catch {
		return {};
	}
}

export function readBackupSchedule(root = dataDir()) {
	return normalizeBackupSchedule(readRaw(root));
}

// Saves the given keys. Throws with a message for the page when a value is not valid.
export function writeBackupSchedule(patch, root = dataDir()) {
	const next = { ...readRaw(root) };
	if (!next || typeof next !== "object" || Array.isArray(next)) throw new Error("Could not read the setting");
	if (patch?.enabled !== undefined) {
		if (typeof patch.enabled !== "boolean") throw new Error("enabled must be true or false");
		next.enabled = patch.enabled;
	}
	if (patch?.everyHours !== undefined) {
		if (!validHours(patch.everyHours)) throw new Error(`everyHours must be one of ${BACKUP_SCHEDULE_HOURS.join(", ")}`);
		next.everyHours = patch.everyHours;
	}
	if (patch?.keep !== undefined) {
		if (!validKeep(patch.keep)) throw new Error(`keep must be a whole number from 1 to ${BACKUP_SCHEDULE_KEEP_MAX}`);
		next.keep = patch.keep;
	}
	const file = backupScheduleFile(root);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const tmp = `${file}.tmp.${process.pid}`;
	fs.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
	fs.renameSync(tmp, file);
	return normalizeBackupSchedule(next);
}

// Modified time (ms) of the newest scheduled backup in a dump folder, or 0 when there is none.
export function lastScheduledBackup(dir) {
	let newest = 0;
	let entries = [];
	try {
		entries = fs.readdirSync(dir, { withFileTypes: true });
	} catch {
		return 0;
	}
	for (const entry of entries) {
		if (!entry.isFile() || !isScheduledDumpName(entry.name)) continue;
		try {
			newest = Math.max(newest, fs.statSync(path.join(dir, entry.name)).mtimeMs);
		} catch {
			// removed between readdir and stat
		}
	}
	return newest;
}

// When the next backup of a site is due (ms), or null when the schedule is off. A site
// with no scheduled backup yet is due now.
export function nextBackupAt(last, settings, now = Date.now()) {
	if (!settings?.enabled) return null;
	if (!last) return now;
	return last + settings.everyHours * HOUR_MS;
}

// The sites to back up now, the longest-waiting first.
//   sites: [{ domain, dbRunning, last }]   last: lastScheduledBackup of its dump folder
//   busy:  Set of domains with an action running (or every domain during a bulk action)
export function dueSites({ sites, settings, now = Date.now(), busy = new Set() }) {
	if (!settings?.enabled) return [];
	return (sites || [])
		.filter((site) => site?.domain && site.dbRunning && !busy.has(site.domain))
		.filter((site) => nextBackupAt(site.last, settings, now) <= now)
		.sort((a, b) => (a.last || 0) - (b.last || 0))
		.map((site) => site.domain);
}

// Domains whose database container runs, from `docker ps` container names.
export function domainsWithRunningDatabase(names, domains) {
	const running = new Set();
	for (const name of names || []) {
		const domain = siteForContainer(name, domains);
		if (!domain) continue;
		if (DB_SERVICES.has(name.slice(domain.length + 1))) running.add(domain);
	}
	return running;
}

// "SCHEDULED_BACKUP:saved <file>" / "SCHEDULED_BACKUP:unchanged <file>" from the shell.
export function parseScheduledResult(text) {
	const match = String(text || "").match(/SCHEDULED_BACKUP:(saved|unchanged) (\S+)/);
	return match ? { result: match[1], file: match[2] } : null;
}

async function runningContainerNames() {
	const result = await dockerCapture(["ps", "--format", "{{.Names}}"]);
	if (result.code !== 0) return null;
	return result.stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

// One scheduled backup. Shares the site's lock with the page's actions, so a restore
// and a backup never run at the same time. A failure goes to Diagnostics and the bar
// under the site's tabs; a saved copy shows in Saved copies. The page's Activity list is
// kept in the browser and only follows tasks the page started, so it does not list these.
async function backupSite(domain) {
	const lockKey = `domain:${domain}`;
	if (locks.has("bulk") || locks.has(lockKey)) return;
	locks.add(lockKey);
	const action = "scheduled backup";
	taskStarted(lockKey, { domain, action, target: domain, started: Date.now() });
	try {
		const result = await runCli(["db", "scheduled-backup", domain], {
			onChunk: (text) => taskOutput(lockKey, text),
			timeoutMs: BACKUP_TIMEOUT_MS,
		});
		const log = stripUrlMarker(`${result.stdout}\n${result.stderr}`).trim();
		const parsed = parseScheduledResult(log);
		if (result.code === 0 && parsed?.result === "unchanged") {
			taskDropped(lockKey);
			return;
		}
		const failed = result.code !== 0;
		const line = failed ? failureLine(log, `Failed to back up ${domain} on schedule`) : "";
		taskFinished(lockKey, { ok: !failed, log, error: line });
		if (failed) {
			recordDiagnostic({ source: "webui", action, target: domain, message: line, detail: log });
			// The bar under the site's tabs: only a failure, so a backup every hour does not
			// hide the user's own last action.
			recordLastAction(domain, action, false, line);
		}
	} catch (error) {
		const message = error?.message || `Failed to back up ${domain} on schedule`;
		taskFinished(lockKey, { ok: false, error: message });
		recordDiagnostic({ source: "webui", action, target: domain, message });
	} finally {
		locks.delete(lockKey);
		markSnapshotDirty();
	}
}

export async function backupScheduleTick(now = Date.now()) {
	const settings = readBackupSchedule();
	if (!settings.enabled) return [];
	const rows = readInstanceSites().filter((row) => row?.domain && row.dbType);
	if (!rows.length) return [];
	const names = await runningContainerNames();
	if (!names) return [];
	const domains = readInstanceSites().map((row) => row.domain).filter(Boolean);
	const dbRunning = domainsWithRunningDatabase(names, domains);
	const busy = locks.has("bulk") ? new Set(domains) : new Set(rows.filter((row) => locks.has(`domain:${row.domain}`)).map((row) => row.domain));
	const sites = rows.map((row) => ({
		domain: row.domain,
		dbRunning: dbRunning.has(row.domain),
		last: lastScheduledBackup(siteDumpDir(row)),
	}));
	const due = dueSites({ sites, settings, now, busy });
	for (const domain of due) {
		// Turned off while the round runs: stop before the next site.
		if (!readBackupSchedule().enabled) break;
		await backupSite(domain);
	}
	return due;
}

// Starts the schedule once per server process (module copies in `next dev` share globalThis).
export function ensureBackupScheduler() {
	const key = "__dockerEnvBackupScheduler";
	if (globalThis[key]) return;
	const state = { running: false };
	globalThis[key] = state;
	const tick = async () => {
		if (state.running) return;
		state.running = true;
		try {
			await backupScheduleTick();
		} catch (error) {
			recordDiagnostic({ source: "webui", action: "scheduled backup", target: "", message: error?.message || "Scheduled backups failed" });
		} finally {
			state.running = false;
		}
	};
	const first = setTimeout(tick, FIRST_TICK_MS);
	const timer = setInterval(tick, TICK_MS);
	first.unref?.();
	timer.unref?.();
}
