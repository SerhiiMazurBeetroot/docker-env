import assert from "node:assert/strict";
import test from "node:test";
import { cpusLabel, highUse, limitChanges, limitChoices, memoryLabel } from "../app/lib/limits.js";
import { streamLimitsSet } from "../lib/cli/limits.js";
import { savedLimits } from "../lib/siteLimits.js";
import { makeEnvDir, withEnv } from "./helpers.mjs";

const GB = 1024 ** 3;

test("limit labels", () => {
	assert.equal(cpusLabel(""), "No limit");
	assert.equal(cpusLabel("0.5"), "0.5 CPU");
	assert.equal(cpusLabel("1"), "1 CPU");
	assert.equal(cpusLabel("4"), "4 CPUs");
	assert.equal(memoryLabel(""), "No limit");
	assert.equal(memoryLabel("512m"), "512 MB");
	assert.equal(memoryLabel("2g"), "2 GB");
});

test("a change becomes CLI arguments; anything else is refused", () => {
	assert.deepEqual(limitChanges({ cpus: "0.5", memory: "none" }), ["cpus=0.5", "memory=none"]);
	assert.deepEqual(limitChanges({ memory: "2g" }), ["memory=2g"]);
	for (const bad of [{}, null, { cpus: "" }, { cpus: 2 }, { cpus: "2; ls" }, { memory: "2gb" }, { cpus: "2", memory: "-1g" }]) {
		assert.equal(limitChanges(bad), null, JSON.stringify(bad));
	}
});

test("a current value that is no longer offered stays in the list", () => {
	assert.deepEqual(limitChoices(["1", "2"], "2"), ["", "1", "2"]);
	assert.deepEqual(limitChoices(["1", "2"], "6"), ["", "6", "1", "2"]);
	assert.deepEqual(limitChoices(undefined, ""), [""]);
});

test("a limited site is high only close to its limit", () => {
	const half = { cpu: 5, mem: 0.5 * GB, memPerc: 50, containerPerc: 50 };
	assert.equal(highUse({ ...half, limited: false }), true);
	assert.equal(highUse({ ...half, limited: true }), false);
	assert.equal(highUse({ ...half, containerPerc: 95, limited: true }), true);
	assert.equal(highUse({ ...half, cpu: 90, limited: true }), true);
	assert.equal(highUse({ ...half, mem: 2 * GB, limited: true }), true);
});

test("saved limits are read from data/limits", (t) => {
	const dir = makeEnvDir(t, {
		".env-core/data/limits/blog.json": '{"cpus": "2", "memory": "2g"}',
		".env-core/data/limits/bad.json": "{",
	});
	withEnv(t, { ENV_DIR: dir, DOCKER_ENV_DIR: dir });
	const none = { cpus: "", memory: "" };
	assert.deepEqual(savedLimits("blog"), { cpus: "2", memory: "2g" });
	assert.deepEqual(savedLimits("shop"), none);
	assert.deepEqual(savedLimits("bad"), none);
	assert.deepEqual(savedLimits("../limits/blog"), none);
});

test("setting limits checks the request before running anything", (t) => {
	const dir = makeEnvDir(t, { ".env-core/data/instances.json": JSON.stringify({ sites: [] }) });
	withEnv(t, { ENV_DIR: dir, DOCKER_ENV_DIR: dir });
	assert.equal(streamLimitsSet("../etc", { cpus: "2" }).error.status, 400);
	assert.equal(streamLimitsSet("blog", {}).error.status, 400);
	assert.equal(streamLimitsSet("blog", { memory: "lots" }).error.status, 400);
	assert.equal(streamLimitsSet("missing", { cpus: "2" }).error.status, 404);
});
