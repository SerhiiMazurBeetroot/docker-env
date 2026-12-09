import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { crashFor, crashTracker, crashesFile, dismissCrash, readCrashes, siteForContainer } from "../lib/crashes.js";
import { crashKey, crashText, newCrashes } from "../app/lib/crash.js";

const T0 = Date.parse("2026-12-09T12:00:00Z");

function ev(action, name, attrs = {}, at = T0) {
	return { Type: "container", Action: action, Actor: { Attributes: { name, ...attrs } }, timeNano: String(at * 1e6) };
}

function tracker(domains = ["wp", "wp-test", "next"]) {
	let store = {};
	const feed = crashTracker({ domains: () => domains, load: () => structuredClone(store), save: (data) => (store = data) });
	return { feed, get: () => store };
}

test("a container belongs to the longest matching site", () => {
	const domains = ["wp", "wp-test"];
	assert.equal(siteForContainer("wp-test-mysql", domains), "wp-test");
	assert.equal(siteForContainer("wp-wordpress", domains), "wp");
	assert.equal(siteForContainer("wp", domains), "wp");
	assert.equal(siteForContainer("nginx-proxy", domains), "");
	assert.equal(siteForContainer("wp-test-share", domains), "", "the share tunnel is not part of the site");
});

test("an error exit is a crash", () => {
	const { feed, get } = tracker();
	assert.equal(feed(ev("die", "wp-test-wordpress", { exitCode: "1", "com.docker.compose.service": "wordpress" })), "wp-test");
	assert.deepEqual(get()["wp-test"], {
		service: "wordpress",
		container: "wp-test-wordpress",
		exitCode: 1,
		oom: false,
		at: "2026-12-09T12:00:00.000Z",
		count: 1,
	});
});

test("stop, restart and rebuild are not crashes", () => {
	const { feed, get } = tracker();
	feed(ev("kill", "wp-test-wordpress", { signal: "15" }, T0));
	assert.equal(feed(ev("die", "wp-test-wordpress", { exitCode: "143" }, T0 + 2000)), "");
	feed(ev("stop", "next-node", {}, T0));
	assert.equal(feed(ev("die", "next-node", { exitCode: "137" }, T0 + 10000)), "");
	assert.deepEqual(get(), {});
});

test("an exit long after a stop is a crash again", () => {
	const { feed } = tracker();
	feed(ev("kill", "next-node", {}, T0));
	assert.equal(feed(ev("die", "next-node", { exitCode: "0" }, T0 + 1000)), "");
	assert.equal(feed(ev("die", "next-node", { exitCode: "1" }, T0 + 60 * 60 * 1000)), "next");
});

test("a clean exit is not a crash, out of memory is", () => {
	const { feed, get } = tracker();
	assert.equal(feed(ev("die", "next-node", { exitCode: "0" })), "");
	feed(ev("oom", "next-node"));
	assert.equal(feed(ev("die", "next-node", { exitCode: "137" })), "next");
	assert.equal(get().next.oom, true);
});

test("a crash loop counts, and stopping the site clears it", () => {
	const { feed, get } = tracker();
	feed(ev("die", "wp-test-wordpress", { exitCode: "255" }, T0));
	feed(ev("die", "wp-test-wordpress", { exitCode: "255" }, T0 + 5000));
	assert.equal(get()["wp-test"].count, 2);
	assert.equal(feed(ev("kill", "wp-test-mysql")), "wp-test");
	assert.deepEqual(get(), {});
});

test("other containers and events are ignored", () => {
	const { feed, get } = tracker();
	assert.equal(feed(ev("die", "nginx-proxy", { exitCode: "1" })), "");
	assert.equal(feed(ev("start", "wp-test-wordpress")), "");
	assert.equal(feed({ Type: "network", Action: "die" }), "");
	assert.deepEqual(get(), {});
});

test("the card shows an alert while down, and for a while once running again", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "crashes-"));
	const entry = { service: "node", container: "next-node", exitCode: 1, oom: false, at: new Date(T0).toISOString(), count: 1 };
	fs.writeFileSync(crashesFile(root), JSON.stringify({ next: entry }));
	const down = [{ name: "next-node", running: false }];
	const up = [{ name: "next-node", running: true }];
	assert.deepEqual(crashFor("next", down, T0 + 60 * 60 * 1000, root), { ...entry, running: false });
	assert.equal(crashFor("next", up, T0 + 5 * 60 * 1000, root).running, true);
	assert.equal(crashFor("next", up, T0 + 20 * 60 * 1000, root), null);
	assert.equal(crashFor("wp", down, T0, root), null);
	assert.equal(dismissCrash("next", root), true);
	assert.deepEqual(readCrashes(root), {});
	assert.equal(dismissCrash("next", root), false);
});

test("alert wording and announcing each crash once", () => {
	assert.equal(crashText({ service: "node", exitCode: 1, count: 1 }), "node exited with code 1");
	assert.equal(crashText({ service: "node", exitCode: 137, oom: true, count: 3 }), "node ran out of memory · 3 times");
	const crash = { container: "next-node", at: "2026-12-09T12:00:00Z" };
	const projects = [{ domain: "next", crash }, { domain: "wp" }];
	assert.deepEqual(newCrashes(projects, new Set()).map((item) => item.domain), ["next"]);
	assert.deepEqual(newCrashes(projects, new Set([crashKey("next", crash)])), []);
});
