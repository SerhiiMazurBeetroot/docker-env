import assert from "node:assert/strict";
import test from "node:test";
import { ACTIONABLE, UPDATES_SECTIONS, updatesCounts, updatesHref, updatesSection, updatesSectionRows } from "../app/lib/updatesSections.js";

const items = [
	{ id: "a", group: "images", status: "update" },
	{ id: "b", group: "images", status: "stale" },
	{ id: "c", group: "npm", status: "major" },
	{ id: "d", group: "npm", status: "ok" },
	{ id: "e", group: "webui", status: "lts" },
	{ id: "f", group: "webui", status: "rebuild" },
	{ id: "g", group: "docker-env", status: "ok" },
	{ id: "h", group: "npm", status: "unknown" },
];

test("/updates opens Overview, /updates/<id> a group", () => {
	assert.equal(updatesSection(undefined).id, "overview");
	assert.equal(updatesSection([]).id, "overview");
	assert.equal(updatesSection(["overview"]).id, "overview");
	assert.equal(updatesSection("npm").label, "npm packages");
	assert.equal(updatesHref("overview"), "/updates");
	assert.equal(updatesHref("docker-env"), "/updates/docker-env");
});

test("unknown or nested paths have no page", () => {
	assert.equal(updatesSection(["nope"]), null);
	assert.equal(updatesSection(["npm", "extra"]), null);
	assert.equal(updatesSection(["__proto__"]), null);
});

test("section ids are unique, and every group the check writes has a section", () => {
	const ids = UPDATES_SECTIONS.map((item) => item.id);
	assert.equal(new Set(ids).size, ids.length);
	for (const group of ["images", "webui", "npm", "docker-env"]) assert.ok(ids.includes(group), group);
});

test("updatesCounts counts only rows with something to do", () => {
	assert.deepEqual(updatesCounts(items), { overview: 3, images: 1, webui: 1, npm: 1, "docker-env": 0 });
	assert.deepEqual(updatesCounts(), { overview: 0, images: 0, webui: 0, npm: 0, "docker-env": 0 });
	assert.equal(updatesCounts([{ id: "x", group: "other", status: "update" }]).overview, 1, "an unknown group still counts in Overview");
});

test("updatesSectionRows splits a group into to do, information and up to date", () => {
	const ids = (rows) => rows.map((item) => item.id);
	const npm = updatesSectionRows("npm", items);
	assert.deepEqual(ids(npm.todo), ["c"]);
	assert.deepEqual(ids(npm.info), ["h"]);
	assert.deepEqual(ids(npm.ok), ["d"]);
	const overview = updatesSectionRows("overview", items);
	assert.deepEqual(ids(overview.todo), ["a", "c", "f"], "Overview: every group's to-do, in the given order");
	assert.deepEqual(overview.info, []);
	assert.deepEqual(overview.ok, []);
	assert.ok(!ACTIONABLE.has("lts") && ACTIONABLE.has("eol"));
});
