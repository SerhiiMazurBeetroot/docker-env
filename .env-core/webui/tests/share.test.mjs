import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { isTunnelUrl, sharedFor } from "../app/lib/share.js";
import { setShareEnabled, shareEnabled, shareFor, shareStateFile } from "../lib/share.js";
import { streamShareAction } from "../lib/cli/siteShare.js";

test("only Cloudflare quick tunnel addresses count as links", () => {
	assert.equal(isTunnelUrl("https://quiet-river-12.trycloudflare.com"), true);
	assert.equal(isTunnelUrl("http://quiet-river-12.trycloudflare.com"), false);
	assert.equal(isTunnelUrl("https://quiet-river-12.trycloudflare.com/path"), false);
	assert.equal(isTunnelUrl("https://evil.example/x.trycloudflare.com"), false);
	assert.equal(isTunnelUrl("javascript:alert(1)"), false);
	assert.equal(isTunnelUrl(""), false);
});

test("how long a site has been shared", () => {
	const now = Date.parse("2026-12-09T12:00:00Z");
	assert.equal(sharedFor("2026-12-09T11:59:40Z", now), "less than a minute");
	assert.equal(sharedFor("2026-12-09T11:48:00Z", now), "12 min");
	assert.equal(sharedFor("2026-12-09T09:55:00Z", now), "2 h 5 min");
	assert.equal(sharedFor("2026-12-09T10:00:00Z", now), "2 h");
	assert.equal(sharedFor("", now), "");
});

test("the setting is off until turned on", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "share-"));
	assert.equal(shareEnabled(root), false);
	assert.deepEqual(setShareEnabled(true, root), { enabled: true });
	assert.equal(shareEnabled(root), true);
	assert.deepEqual(setShareEnabled(false, root), { enabled: false });
	fs.writeFileSync(path.join(root, "share.json"), "not json");
	assert.equal(shareEnabled(root), false);
});

test("a site's link shows only while its tunnel runs", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "share-"));
	const file = shareStateFile("blog", root);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, JSON.stringify({ url: "https://quiet-river-12.trycloudflare.com", started: "2026-12-09T11:00:00Z" }));
	const running = [{ Names: "blog-share", State: "running" }];
	assert.deepEqual(shareFor("blog", running, root), { url: "https://quiet-river-12.trycloudflare.com", started: "2026-12-09T11:00:00Z" });
	assert.equal(shareFor("blog", [{ Names: "blog-share", State: "exited" }], root), null);
	assert.equal(shareFor("blog", [], root), null);
	assert.equal(shareFor("shop", [{ Names: "shop-share", State: "running" }], root), null);
	fs.writeFileSync(file, JSON.stringify({ url: "https://evil.example" }));
	assert.equal(shareFor("blog", running, root), null);
});

test("share actions check what they act on", () => {
	assert.equal(streamShareAction("blog", "open").error.status, 404);
	assert.equal(streamShareAction("../blog", "start").error.status, 400);
});
