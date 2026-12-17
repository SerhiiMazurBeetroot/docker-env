import fs from "fs";
import path from "path";
import { streamLockedCli } from "./stream.js";
import { cleanTaskId, domainTasks } from "./tasks.js";
import { envDir, isSafeDomain, locks } from "./shared.js";
import { dumpExtension, dumpFitsDatabase, isSafeDumpName } from "../../app/lib/dumps.js";
import { siteDatabaseRunning, siteDumpDir, siteRow } from "../siteFiles.js";
import { lastScheduledBackup, nextBackupAt, readBackupSchedule } from "../backupSchedule.js";

// Database tools for the project drawer. The shell owns the rules (where dumps
// live, which container holds the database); Node lists, serves and receives files.

const DB_ACTIONS = new Set(["backup", "import", "replace"]);
const DB_TERM_MAX = 500;

// Dump names and extensions: app/lib/dumps.js (shared with the page).
export { dumpExtension, isSafeDumpName };

export function isCompressedDump(name) {
	return dumpExtension(name) === ".sql.gz";
}

// Search and replace terms go to the shell as single argv items, never through a shell.
// Control characters are refused so a term cannot span lines in logs or SQL files.
export function isSafeTerm(value, { allowEmpty = false } = {}) {
	const text = String(value ?? "");
	if (!text) return allowEmpty;
	if (text.length > DB_TERM_MAX) return false;
	return !/[\u0000-\u001f\u007f]/.test(text);
}

// The dump folder must sit inside ENV_DIR; a shell answer pointing elsewhere is ignored.
export function dumpDirInside(dir, root = envDir()) {
	if (!dir || !path.isAbsolute(dir)) return "";
	const resolved = path.resolve(dir);
	const base = path.resolve(root);
	return resolved.startsWith(`${base}${path.sep}`) ? resolved : "";
}

export function dumpPath(dir, name) {
	if (!dir || !isSafeDumpName(name)) return "";
	const file = path.resolve(dir, name);
	return path.dirname(file) === path.resolve(dir) ? file : "";
}

// Dumps in the folder, newest first. With dbType, only the ones that database can restore
// (a PostgreSQL .dump is left out for MySQL).
export function listDumps(dir, dbType = "") {
	if (!dir) return [];
	let entries = [];
	try {
		entries = fs.readdirSync(dir, { withFileTypes: true });
	} catch {
		return [];
	}
	const files = [];
	for (const entry of entries) {
		if (!entry.isFile() || !isSafeDumpName(entry.name)) continue;
		if (dbType && !dumpFitsDatabase(entry.name, dbType)) continue;
		try {
			const stat = fs.statSync(path.join(dir, entry.name));
			files.push({ name: entry.name, size: stat.size, mtime: stat.mtime.toISOString() });
		} catch {
			// removed between readdir and stat
		}
	}
	return files.sort((a, b) => b.mtime.localeCompare(a.mtime) || a.name.localeCompare(b.name));
}

// Unused name in dir: blog.sql, then blog-1.sql, blog-2.sql, ...
export function freeDumpName(dir, wanted) {
	const ext = dumpExtension(wanted) || ".sql";
	const stem = wanted.slice(0, -ext.length);
	let name = wanted;
	for (let i = 1; fs.existsSync(path.join(dir, name)); i += 1) {
		name = `${stem}-${i}${ext}`;
	}
	return name;
}

// Database type and name from instances.json, the dump folder from the site type, the
// files from disk, the running state from the last snapshot: no CLI, so it is quick.
export async function readDatabaseInfo(domain) {
	if (!isSafeDomain(domain)) {
		return { status: 400, body: { ok: false, error: "Invalid domain" } };
	}
	const row = siteRow(domain);
	if (!row) return { status: 404, body: { ok: false, error: "Unknown project" } };
	const dir = row.dbType ? dumpDirInside(siteDumpDir(row)) : "";
	const schedule = readBackupSchedule();
	return {
		status: 200,
		body: {
			ok: true,
			dbType: row.dbType || "",
			dbName: row.dbName || "",
			container: "",
			running: row.dbType ? siteDatabaseRunning(domain) : false,
			dir,
			files: row.dbType ? listDumps(dir, row.dbType) : [],
			busy: locks.has(`domain:${domain}`) || locks.has("bulk"),
			// Settings → Scheduled backups, and when this site's next one is due.
			schedule: {
				enabled: schedule.enabled,
				everyHours: schedule.everyHours,
				keep: schedule.keep,
				nextAt: row.dbType && dir ? nextBackupAt(lastScheduledBackup(dir), schedule) : null,
			},
		},
	};
}

export function streamDatabaseAction(domain, action, body, signal) {
	if (!DB_ACTIONS.has(action)) {
		return { error: { status: 404, body: { ok: false, error: "Not found" } } };
	}
	if (!isSafeDomain(domain)) {
		return { error: { status: 400, body: { ok: false, error: "Invalid domain" } } };
	}

	const args = ["db", action, domain];
	let label = `db ${action}`;

	if (action === "import") {
		const file = String(body?.file || "");
		if (!isSafeDumpName(file)) {
			return { error: { status: 400, body: { ok: false, error: "Invalid dump file name" } } };
		}
		args.push(file);
		label = "db restore";
	}

	if (action === "replace") {
		const search = body?.search;
		const replace = body?.replace ?? "";
		if (!isSafeTerm(search) || !isSafeTerm(replace, { allowEmpty: true })) {
			return {
				error: {
					status: 400,
					body: { ok: false, error: `Terms must be one line, up to ${DB_TERM_MAX} characters. Search cannot be empty.` },
				},
			};
		}
		args.push(String(search), String(replace));
		label = "search-replace";
	}

	return streamLockedCli(args, `domain:${domain}`, signal, {
		domain,
		// The page's own id for this task, so a reloaded page can find it again.
		taskId: cleanTaskId(body?.taskId),
		action: label,
		target: domain,
		timeoutMs: 30 * 60 * 1000,
	});
}

// A browser file name made safe for the dump folder, or "" when nothing usable is left.
export function sanitizeDumpName(raw) {
	const base = String(raw || "").split(/[\\/]/).pop() || "";
	const ext = dumpExtension(base);
	if (!ext) return "";
	const stem = base
		.slice(0, -ext.length)
		.replace(/[^A-Za-z0-9._-]+/g, "-")
		.replace(/\.{2,}/g, ".")
		.replace(/^[^A-Za-z0-9]+/, "")
		.slice(0, 180);
	const name = `${stem}${ext}`;
	return isSafeDumpName(name) ? name : "";
}

// Database tasks of one site the server knows about, for a page that reloaded mid-task.
// Only tasks started with a page task id are listed; the full log is sent for each.
export function listDatabaseTasks(domain) {
	if (!isSafeDomain(domain)) {
		return { status: 400, body: { ok: false, error: "Invalid domain" } };
	}
	const tasks = domainTasks(domain)
		.filter((task) => task.taskId)
		.map(({ taskId, action, state, started, ended, error, log }) => ({ taskId, action, state, started, ended, error, log }));
	return { status: 200, body: { ok: true, tasks } };
}
