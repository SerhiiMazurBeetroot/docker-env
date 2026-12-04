import assert from "node:assert/strict";
import test from "node:test";
import { cleanVersionChanges, compareVersions, versionRows } from "../lib/cli/versions.js";

const catalog = {
	php: ["8.5", "8.4", "8.3", "8.2"],
	wordpress: ["7.1.5", "7.0.4", "6.9.4"],
	node: ["26", "24", "22"],
	directus: ["12.7.0", "11.17.4"],
	elasticsearch: ["9.5.7", "8.19.26"],
};

test("rows follow the site type", () => {
	assert.deepEqual(versionRows("wordpress", { PHP_VERSION: "8.2", WP_VERSION: "6.9.4" }, catalog).map((row) => row.key), ["PHP_VERSION", "WP_VERSION"]);
	assert.deepEqual(versionRows("nextjs", { NODE_VERSION: "22" }, catalog)[0].choices, ["26", "24", "22"]);
	assert.deepEqual(versionRows("laravel", {}, catalog), []);
});

test("forward-only versions offer nothing older than the current one", () => {
	const [row] = versionRows("directus", { DIRECTUS_VERSION: "12.7.0" }, catalog);
	assert.deepEqual(row.choices, ["12.7.0"]);
	assert.equal(row.forwardOnly, true);
	assert.equal(row.backsUp, true);
	assert.deepEqual(versionRows("directus", { DIRECTUS_VERSION: "11.17.4" }, catalog)[0].choices, ["12.7.0", "11.17.4"]);
});

test("changes are checked against the site type", () => {
	assert.deepEqual(cleanVersionChanges("wordpress", { PHP_VERSION: "8.4", WP_VERSION: "" }), { PHP_VERSION: "8.4" });
	assert.equal(cleanVersionChanges("wordpress", { NODE_VERSION: "22" }), null);
	assert.equal(cleanVersionChanges("php", { PHP_VERSION: "8.4; rm -rf /" }), null);
	assert.equal(cleanVersionChanges("php", {}), null);
});

test("versions compare by number", () => {
	assert.ok(compareVersions("12.7.0", "11.17.4") > 0);
	assert.ok(compareVersions("8.19.26", "9.5.7") < 0);
	assert.equal(compareVersions("22", "22.0"), 0);
});
