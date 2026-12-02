import assert from "node:assert/strict";
import test from "node:test";
import {
	ACTIVITY_LOG_MAX,
	ACTIVITY_MAX,
	ACTIVITY_STORAGE_KEY,
	INTERRUPTED_NOTE,
	addActivity,
	failureReason,
	formatBytes,
	formatDuration,
	loadActivity,
	saveActivity,
	shortFolder,
	timeAgo,
	trimActivityForStorage,
	updateActivity,
} from "../app/lib/database.js";

test("formatBytes picks a readable unit", () => {
	assert.equal(formatBytes(512), "512 B");
	assert.equal(formatBytes(104195), "102 KB");
	assert.equal(formatBytes(12503400), "11.9 MB");
	assert.equal(formatBytes(3 * 1024 ** 3), "3.00 GB");
	assert.equal(formatBytes(-1), "");
	assert.equal(formatBytes("x"), "");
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
