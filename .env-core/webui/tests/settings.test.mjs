import assert from "node:assert/strict";
import test from "node:test";
import { SETTINGS_GROUPS, SETTINGS_SECTIONS, settingsGroup, settingsHref, settingsSection } from "../app/lib/settingsSections.js";

test("/settings opens the first section", () => {
	assert.equal(settingsSection(undefined).id, "appearance");
	assert.equal(settingsSection([]).id, "appearance");
});

test("a known section is found by its path segment", () => {
	assert.equal(settingsSection(["console"]).label, "Console and logs");
	assert.equal(settingsSection("usage").label, "Usage statistics");
});

test("renamed sections keep their old address", () => {
	assert.equal(settingsSection(["git"]).label, "Git accounts");
	assert.equal(settingsSection(["sharing"]).label, "Share links");
	assert.equal(settingsSection(["access"]).label, "Web UI sign-in");
	// Logs joined Console.
	assert.equal(settingsSection(["logs"]).id, "console");
});

test("unknown or nested paths have no page", () => {
	assert.equal(settingsSection(["nope"]), null);
	assert.equal(settingsSection(["logs", "extra"]), null);
	assert.equal(settingsSection(["__proto__"]), null);
	assert.equal(settingsSection(["constructor"]), null);
});

test("section ids are unique and link to /settings/<id>", () => {
	const ids = SETTINGS_SECTIONS.map((item) => item.id);
	assert.equal(new Set(ids).size, ids.length);
	assert.equal(settingsHref("access"), "/settings/access");
});

test("every section is in a group, and each group's sections sit together", () => {
	const order = SETTINGS_GROUPS.map((group) => group.id);
	const seen = SETTINGS_SECTIONS.map((item) => item.group);
	for (const group of seen) assert.ok(settingsGroup(group), group);
	// Groups appear in SETTINGS_GROUPS order and never come back after another one.
	const runs = seen.filter((group, index) => group !== seen[index - 1]);
	assert.deepEqual(runs, order);
});
