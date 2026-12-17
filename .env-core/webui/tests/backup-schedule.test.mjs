import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
	BACKUP_SCHEDULE_DEFAULTS,
	domainsWithRunningDatabase,
	dueSites,
	lastScheduledBackup,
	nextBackupAt,
	normalizeBackupSchedule,
	parseScheduledResult,
	readBackupSchedule,
	writeBackupSchedule,
} from "../lib/backupSchedule.js";
import { isScheduledDumpName } from "../app/lib/dumps.js";
import { timeUntil } from "../app/lib/format.js";
import { makeEnvDir } from "./helpers.mjs";

const HOUR = 60 * 60 * 1000;
const ON = { enabled: true, everyHours: 6, keep: 8 };

test("settings: on by default, every 6 h, keep 8", (t) => {
	const root = path.join(makeEnvDir(t), ".env-core", "data");
	assert.deepEqual(readBackupSchedule(root), { enabled: true, everyHours: 6, keep: 8 });
	assert.deepEqual(BACKUP_SCHEDULE_DEFAULTS, { enabled: true, everyHours: 6, keep: 8 });
});

test("settings: bad saved values fall back to the defaults, one by one", () => {
	assert.deepEqual(normalizeBackupSchedule({ enabled: "yes", everyHours: 5, keep: 0 }), ON);
	assert.deepEqual(normalizeBackupSchedule({ enabled: false, everyHours: 24, keep: 50 }), { enabled: false, everyHours: 24, keep: 50 });
	assert.deepEqual(normalizeBackupSchedule(null), ON);
	assert.deepEqual(normalizeBackupSchedule([1, 2]), ON);
	assert.equal(normalizeBackupSchedule({ keep: 2.5 }).keep, 8);
});

test("settings: write keeps other keys and refuses bad values", (t) => {
	const root = path.join(makeEnvDir(t), ".env-core", "data");
	assert.deepEqual(writeBackupSchedule({ enabled: false }, root), { enabled: false, everyHours: 6, keep: 8 });
	assert.deepEqual(writeBackupSchedule({ everyHours: 12, keep: 3 }, root), { enabled: false, everyHours: 12, keep: 3 });
	assert.throws(() => writeBackupSchedule({ everyHours: 5 }, root), /everyHours must be one of/);
	assert.throws(() => writeBackupSchedule({ keep: 51 }, root), /keep must be/);
	assert.throws(() => writeBackupSchedule({ enabled: "no" }, root), /enabled must be/);
	assert.deepEqual(readBackupSchedule(root), { enabled: false, everyHours: 12, keep: 3 });
	const saved = JSON.parse(fs.readFileSync(path.join(root, "backup-schedule.json"), "utf8"));
	assert.deepEqual(saved, { enabled: false, everyHours: 12, keep: 3 });
});

test("scheduled dump names", () => {
	assert.equal(isScheduledDumpName("dump-blog-2024-01-02-030405-scheduled.sql"), true);
	assert.equal(isScheduledDumpName("dump-my-db-2024-01-02-030405-scheduled.sql"), true);
	assert.equal(isScheduledDumpName("dump-blog-2024-01-02-030405.sql"), false);
	assert.equal(isScheduledDumpName("dump-blog-scheduled.sql"), false);
	assert.equal(isScheduledDumpName("dump-blog-2024-01-02-030405-scheduled.sql.gz"), false);
});

test("lastScheduledBackup: newest scheduled file by time, ignoring the others", (t) => {
	const dir = path.join(makeEnvDir(t), "db");
	fs.mkdirSync(dir);
	const put = (name, ms) => {
		fs.writeFileSync(path.join(dir, name), "x");
		fs.utimesSync(path.join(dir, name), ms / 1000, ms / 1000);
	};
	assert.equal(lastScheduledBackup(dir), 0);
	put("dump-blog-2024-01-01-000000-scheduled.sql", 1_000_000_000_000);
	put("dump-blog-2024-01-02-000000-scheduled.sql", 1_000_000_500_000);
	put("dump-blog-2024-01-03-000000.sql", 1_000_009_000_000);
	assert.equal(lastScheduledBackup(dir), 1_000_000_500_000);
	assert.equal(lastScheduledBackup(path.join(dir, "missing")), 0);
});

test("nextBackupAt: now with no copy yet, one interval after the last, null when off", () => {
	assert.equal(nextBackupAt(0, ON, 5000), 5000);
	assert.equal(nextBackupAt(1000, ON, 5000), 1000 + 6 * HOUR);
	assert.equal(nextBackupAt(1000, { ...ON, enabled: false }, 5000), null);
});

test("dueSites: running, not busy, older than the interval; longest-waiting first", () => {
	const now = 100 * HOUR;
	const sites = [
		{ domain: "fresh", dbRunning: true, last: now - 1 * HOUR },
		{ domain: "old", dbRunning: true, last: now - 7 * HOUR },
		{ domain: "never", dbRunning: true, last: 0 },
		{ domain: "stopped", dbRunning: false, last: 0 },
		{ domain: "busy", dbRunning: true, last: 0 },
		{ domain: "exact", dbRunning: true, last: now - 6 * HOUR },
	];
	assert.deepEqual(dueSites({ sites, settings: ON, now, busy: new Set(["busy"]) }), ["never", "old", "exact"]);
	assert.deepEqual(dueSites({ sites, settings: { ...ON, enabled: false }, now }), []);
	assert.deepEqual(dueSites({ sites, settings: { ...ON, everyHours: 1 }, now }), ["never", "busy", "old", "exact", "fresh"]);
	assert.deepEqual(dueSites({ sites: [], settings: ON, now }), []);
});

test("domainsWithRunningDatabase: <domain>-mysql or <domain>-postgres, never phpMyAdmin", () => {
	const names = ["wp-1-wordpress", "wp-1-phpmyadmin", "wp-1-mysql", "shop-phpmyadmin", "signal-desk-postgres", "wp-mysql-extra", "nginx-proxy"];
	const running = domainsWithRunningDatabase(names, ["wp-1", "shop", "signal-desk", "wp"]);
	assert.deepEqual([...running].sort(), ["signal-desk", "wp-1"]);
});

test("parseScheduledResult reads the shell's last line", () => {
	assert.deepEqual(parseScheduledResult("Backup done\nSCHEDULED_BACKUP:saved dump-a-2024-01-01-000000-scheduled.sql\n"), {
		result: "saved",
		file: "dump-a-2024-01-01-000000-scheduled.sql",
	});
	assert.equal(parseScheduledResult("SCHEDULED_BACKUP:unchanged x.sql").result, "unchanged");
	assert.equal(parseScheduledResult("DB dump not created"), null);
});

test("timeUntil wording", () => {
	assert.equal(timeUntil(1000, 5000), "in a few minutes");
	assert.equal(timeUntil(25 * 60 * 1000, 0), "in 25 min");
	assert.equal(timeUntil(3 * HOUR, 0), "in about 3 h");
	assert.equal(timeUntil(NaN, 0), "");
});
