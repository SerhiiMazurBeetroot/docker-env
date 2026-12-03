import assert from "node:assert/strict";
import test from "node:test";
import { SETTINGS_SECTIONS, settingsHref, settingsSection } from "../app/lib/settingsSections.js";

test("/settings opens the first section", () => {
	assert.equal(settingsSection(undefined).id, "appearance");
	assert.equal(settingsSection([]).id, "appearance");
});

test("a known section is found by its path segment", () => {
	assert.equal(settingsSection(["logs"]).id, "logs");
	assert.equal(settingsSection("usage").label, "Usage statistics");
});

test("unknown or nested paths have no page", () => {
	assert.equal(settingsSection(["nope"]), null);
	assert.equal(settingsSection(["logs", "extra"]), null);
	assert.equal(settingsSection(["__proto__"]), null);
});

test("section ids are unique and link to /settings/<id>", () => {
	const ids = SETTINGS_SECTIONS.map((item) => item.id);
	assert.equal(new Set(ids).size, ids.length);
	assert.equal(settingsHref("access"), "/settings/access");
});
