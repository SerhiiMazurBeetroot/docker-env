import assert from "node:assert/strict";
import test from "node:test";
import {
	ACTIVITY_LOG_MAX,
	ACTIVITY_MAX,
	ACTIVITY_STORAGE_KEY,
	INTERRUPTED_NOTE,
	addActivity,
	failureReason,
	formatDuration,
	loadActivity,
	mergeServerTasks,
	needsServerSync,
	saveActivity,
	shortFolder,
	trimActivityForStorage,
	updateActivity,
} from "../app/lib/database.js";
import { formatBytes, timeAgo } from "../app/lib/format.js";

test("formatBytes picks a readable unit", () => {
	assert.equal(formatBytes(512), "512 B");
	assert.equal(formatBytes(104195), "102 KB");
	assert.equal(formatBytes(12503400), "11.9 MB");
	assert.equal(formatBytes(3 * 1024 ** 3), "3.00 GB");
	assert.equal(formatBytes(-1), "");
	assert.equal(formatBytes("x"), "");
	assert.equal(formatBytes(null), "");
	assert.equal(formatBytes(0), "0 B");
});

test("timeAgo says how long ago a copy was made", () => {
	const now = Date.parse("2026-12-01T20:00:00Z");
	assert.equal(timeAgo("2026-12-01T19:59:30Z", now), "just now");
	assert.equal(timeAgo("2026-12-01T19:55:00Z", now), "5 min ago");
	assert.equal(timeAgo("2026-12-01T17:00:00Z", now), "3 h ago");
	assert.equal(timeAgo("2026-11-30T20:00:00Z", now), "yesterday");
	assert.equal(timeAgo("2026-11-27T20:00:00Z", now), "4 days ago");
	assert.equal(timeAgo("2026-12-01T20:05:00Z", now), "just now", "clock skew is not negative");
	assert.equal(timeAgo("not a date", now), "");
	assert.equal(timeAgo("2026-11-10T20:00:00Z", now), "3 weeks ago", "older ones in weeks, then months");
	assert.equal(timeAgo("2026-08-01T20:00:00Z", now), "4 months ago");
});

test("failureReason prefers the first [ERROR] line", () => {
	const log = "Restoring x...\n\u001b[0;101m[ERROR]\u001b[0;31m Database container is not running: blog-mysql\u001b[0m\n[ERROR] later fallout\n";
	assert.equal(failureReason(log), "Database container is not running: blog-mysql");
	assert.equal(failureReason("step one\nmysqladmin: connect failed\n\n"), "mysqladmin: connect failed");
	assert.equal(failureReason(""), "");
});

test("shortFolder keeps the last two parts of the path", () => {
	assert.equal(shortFolder("/env/wordpress/dev.blog.local/wp-database"), "dev.blog.local/wp-database");
	assert.equal(shortFolder("db"), "db");
	assert.equal(shortFolder(""), "");
});

test("formatDuration stays short", () => {
	assert.equal(formatDuration(400), "0 s");
	assert.equal(formatDuration(8200), "8 s");
	assert.equal(formatDuration(65000), "1 min 5 s");
	assert.equal(formatDuration(120000), "2 min");
	assert.equal(formatDuration(12 * 60000 + 30000), "13 min");
	assert.equal(formatDuration("x"), "");
});

test("activity history is newest first, capped, and updated by id", () => {
	let list = [];
	for (let i = 1; i <= ACTIVITY_MAX + 3; i += 1) list = addActivity(list, { id: i, state: "ok" });
	assert.equal(list.length, ACTIVITY_MAX);
	assert.equal(list[0].id, ACTIVITY_MAX + 3);

	list = addActivity(list, { id: 99, kind: "import", state: "running" });
	list = updateActivity(list, 99, { state: "failed", log: "boom" });
	assert.deepEqual(list[0], { id: 99, kind: "import", state: "failed", log: "boom" });
	assert.equal(list[1].state, "ok", "other entries are untouched");
	assert.deepEqual(addActivity(null, { id: 1 }), [{ id: 1 }]);
	assert.deepEqual(updateActivity(undefined, 1, {}), []);
});

function memoryStorage(initial = {}) {
	const data = { ...initial };
	return {
		data,
		getItem: (key) => (key in data ? data[key] : null),
		setItem: (key, value) => {
			data[key] = String(value);
		},
		removeItem: (key) => {
			delete data[key];
		},
	};
}

test("activity history round-trips through storage", () => {
	const storage = memoryStorage();
	const history = { "wp-test": [{ id: 2, kind: "import", state: "ok", log: "done" }, { id: 1, kind: "backup", state: "ok" }] };
	saveActivity(history, storage);
	assert.deepEqual(loadActivity(storage), history);
});

test("a task still running when the page reloaded comes back as interrupted", () => {
	const storage = memoryStorage({
		[ACTIVITY_STORAGE_KEY]: JSON.stringify({ blog: [{ id: 5, kind: "import", state: "running", started: 5, percent: 40 }] }),
	});
	const [entry] = loadActivity(storage).blog;
	assert.equal(entry.state, "interrupted");
	assert.equal(entry.error, INTERRUPTED_NOTE);
});

test("saved history is trimmed: long logs keep their end, progress is dropped, empty sites go away", () => {
	const long = `start-${"x".repeat(ACTIVITY_LOG_MAX)}-end`;
	const trimmed = trimActivityForStorage({ blog: [{ id: 1, kind: "upload", state: "running", percent: 50, log: long }], empty: [] });
	assert.deepEqual(Object.keys(trimmed), ["blog"]);
	assert.equal(trimmed.blog[0].percent, undefined);
	assert.ok(trimmed.blog[0].log.endsWith("-end"));
	assert.ok(trimmed.blog[0].log.startsWith("…\n"));
	assert.ok(trimmed.blog[0].log.length <= ACTIVITY_LOG_MAX + 2);

	const storage = memoryStorage({ [ACTIVITY_STORAGE_KEY]: "{}" });
	saveActivity({ blog: [] }, storage);
	assert.equal(storage.getItem(ACTIVITY_STORAGE_KEY), null, "clearing the last site removes the key");
});

test("broken or odd saved data never breaks the dashboard", () => {
	assert.deepEqual(loadActivity(memoryStorage({ [ACTIVITY_STORAGE_KEY]: "not json" })), {});
	assert.deepEqual(loadActivity(memoryStorage({ [ACTIVITY_STORAGE_KEY]: JSON.stringify({ blog: "x", ok: [null, { id: 1 }, { id: 2, kind: "backup", state: "ok" }] }) })), {
		ok: [{ id: 2, kind: "backup", state: "ok" }],
	});
	assert.deepEqual(loadActivity(null), {});
	const full = { getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); }, removeItem: () => {} };
	assert.doesNotThrow(() => saveActivity({ blog: [{ id: 1, kind: "backup", state: "ok" }] }, full));
});

test("entries cut off by a reload are picked up again from the server", () => {
	const list = [
		{ id: 3, kind: "import", state: "interrupted", error: INTERRUPTED_NOTE },
		{ id: 2, kind: "backup", state: "interrupted", error: INTERRUPTED_NOTE },
		{ id: 1, kind: "replace", state: "interrupted", error: INTERRUPTED_NOTE },
		{ id: 9, kind: "backup", state: "running" },
	];
	assert.equal(needsServerSync(list), true);
	const merged = mergeServerTasks(list, [
		{ taskId: "3", state: "running", log: "Restoring x...\n" },
		{ taskId: "2", state: "ok", log: "Backup done", ended: 50 },
		{ taskId: "9", state: "ok", log: "not mine to touch" },
	]);
	assert.deepEqual(
		merged.map((e) => [e.id, e.state, !!e.resumed]),
		[
			[3, "running", true],
			[2, "ok", false],
			[1, "interrupted", false],
			[9, "running", false],
		],
	);
	assert.equal(merged[0].log, "Restoring x...\n");
	assert.equal(merged[0].error, "");
	assert.equal(merged[1].log, "Backup done");
	assert.equal(merged[1].ended, 50);
	assert.equal(merged[2].error, INTERRUPTED_NOTE, "unknown to the server stays interrupted");
	assert.equal(merged[3].log, undefined, "a task this page runs itself is left alone");
});

test("a picked-up task finishes, fails, or is lost on a later check", () => {
	const running = [{ id: 3, kind: "import", state: "running", resumed: true, log: "half" }];
	assert.equal(needsServerSync(running), true);

	const done = mergeServerTasks(running, [{ taskId: 3, state: "failed", error: "Import failed: x.sql", log: "..." }]);
	assert.equal(done[0].state, "failed");
	assert.equal(done[0].error, "Import failed: x.sql");
	assert.equal(needsServerSync(done), false);

	const coloured = mergeServerTasks(running, [{ taskId: 3, state: "ok", log: "\u001b[0;93mRestoring x.sql \u001b[0m\n\u001b[0;32m[SUCCESS] \u001b[0mdone" }]);
	assert.equal(coloured[0].log, "Restoring x.sql \n[SUCCESS] done", "colour codes from the server are removed");

	const failedNoError = mergeServerTasks(running, [{ taskId: "3", state: "failed", log: "step\n[ERROR] Database not ready" }]);
	assert.equal(failedNoError[0].error, "Database not ready", "the reason comes from the log when the server has none");

	const lost = mergeServerTasks(running, []);
	assert.equal(lost[0].state, "interrupted", "the server restarted mid-task");
	assert.equal(needsServerSync([{ id: 1, state: "ok" }]), false);
	assert.deepEqual(mergeServerTasks(null, []), []);
});

