import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { cleanSnapshotName, isSafeSnapshotId, versionChanges } from "../app/lib/snapshots.js";
import { formatBytes } from "../app/lib/format.js";
import { listSnapshots, streamSnapshotAction } from "../lib/cli/siteSnapshots.js";

test("snapshot ids are the shell's timestamps", () => {
	assert.equal(isSafeSnapshotId("2026-12-09-143012"), true);
	assert.equal(isSafeSnapshotId("2026-12-09-143012-2"), true);
	assert.equal(isSafeSnapshotId("../2026-12-09-143012"), false);
	assert.equal(isSafeSnapshotId(".tmp-2026-12-09-143012"), false);
	assert.equal(isSafeSnapshotId(""), false);
});

test("snapshot names are one short line", () => {
	assert.equal(cleanSnapshotName("  before\nupdate  "), "beforeupdate");
	assert.equal(cleanSnapshotName("a".repeat(120)).length, 80);
	assert.equal(cleanSnapshotName(null), "");
});

test("sizes and version changes read as people write them", () => {
	assert.equal(formatBytes(512), "512 B");
	assert.equal(formatBytes(1572864), "1.5 MB");
	assert.deepEqual(versionChanges({ PHP_VERSION: "8.2", WP_VERSION: "7.0" }, { PHP_VERSION: "8.4", WP_VERSION: "7.0" }), [
		{ key: "PHP_VERSION", then: "8.2", now: "8.4" },
	]);
	assert.deepEqual(versionChanges({}, { PHP_VERSION: "8.4" }), []);
});

test("the list has complete snapshots only, newest first", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "snapshots-"));
	const dir = path.join(root, "snapshots", "blog");
	const write = (id, meta) => {
		fs.mkdirSync(path.join(dir, id), { recursive: true });
		if (meta) fs.writeFileSync(path.join(dir, id, "snapshot.json"), JSON.stringify(meta));
	};
	write("2026-12-01-100000", { name: "old", size: 10, database: "MYSQL", versions: { PHP_VERSION: "8.3" } });
	write("2026-12-09-100000", { name: "", size: 20, auto: true });
	write(".tmp-2026-12-09-110000", { name: "half" });
	write("2026-12-09-120000", null);
	write("not-a-snapshot", { name: "x" });

	const list = listSnapshots("blog", root);
	assert.deepEqual(
		list.map((item) => item.id),
		["2026-12-09-100000", "2026-12-01-100000"],
	);
	assert.equal(list[0].auto, true);
	assert.equal(list[1].database, "MYSQL");
	assert.deepEqual(list[1].versions, { PHP_VERSION: "8.3" });
	assert.deepEqual(listSnapshots("nothing", root), []);
	fs.rmSync(root, { recursive: true, force: true });
});

test("snapshot requests are checked before the CLI runs", () => {
	assert.equal(streamSnapshotAction("blog", "list", {}).error.status, 404);
	assert.equal(streamSnapshotAction("../blog", "create", {}).error.status, 400);
	assert.equal(streamSnapshotAction("blog", "restore", { id: "../x" }).error.status, 400);
	assert.equal(streamSnapshotAction("blog", "delete", {}).error.status, 400);
});
