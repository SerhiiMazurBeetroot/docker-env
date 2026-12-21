import assert from "node:assert/strict";
import test from "node:test";
import { safeRedirectPath } from "../app/lib/redirect.js";

const ORIGIN = "http://127.0.0.1:7777";

test("safeRedirectPath keeps a page of the Web UI, with its query and hash", () => {
	assert.equal(safeRedirectPath("/settings", ORIGIN), "/settings");
	assert.equal(safeRedirectPath("/site/a.local?tab=git#log", ORIGIN), "/site/a.local?tab=git#log");
	assert.equal(safeRedirectPath("http://127.0.0.1:7777/updates", ORIGIN), "/updates");
});

test("safeRedirectPath sends anything that leaves the Web UI to the start page", () => {
	for (const from of [
		"//evil.example",
		"//evil.example/settings",
		"/\\evil.example",
		"\\\\evil.example",
		"/\t/evil.example",
		"https://evil.example/",
		"http://127.0.0.1:7007/",
		"javascript:alert(1)",
		"data:text/html,hi",
	]) {
		assert.equal(safeRedirectPath(from, ORIGIN), "/", from);
	}
});

test("safeRedirectPath never returns to the login page, and empty means the start page", () => {
	assert.equal(safeRedirectPath("/login", ORIGIN), "/");
	assert.equal(safeRedirectPath("/login?from=/x", ORIGIN), "/");
	assert.equal(safeRedirectPath("", ORIGIN), "/");
	assert.equal(safeRedirectPath(null, ORIGIN), "/");
});
