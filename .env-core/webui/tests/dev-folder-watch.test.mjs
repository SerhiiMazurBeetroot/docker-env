import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { folders, added } = require("../dev-folder-watch.js");

test("the dev folder watch lists source folders and spots new ones", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "folders-"));
	for (const dir of ["app/api/one", "app/node_modules/pkg", "node_modules/pkg", ".next/dev", ".git/objects", "lib", "tests/fixtures", "test-results/run"]) {
		fs.mkdirSync(path.join(root, dir), { recursive: true });
	}
	fs.writeFileSync(path.join(root, "app/page.js"), "");
	const before = folders(root);
	assert.deepEqual([...before].map((dir) => path.relative(root, dir)).sort(), ["app", "app/api", "app/api/one", "lib"]);

	fs.mkdirSync(path.join(root, "app/api/two/[id]"), { recursive: true });
	fs.writeFileSync(path.join(root, "lib/new-file.js"), "");
	const now = folders(root);
	assert.deepEqual(
		added(before, now)
			.map((dir) => path.relative(root, dir))
			.sort(),
		["app/api/two", "app/api/two/[id]"],
	);
	assert.deepEqual(added(now, folders(root)), [], "nothing new, nothing to do");
});
