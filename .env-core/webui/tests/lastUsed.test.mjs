import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { idleDays, isIdle, lastUsedLine } from "../app/lib/lastUsed.js";
import { timeAgo } from "../app/lib/format.js";
import { filterProjects, projectStats, statusFilters } from "../app/lib/projects.js";
import { RUNNING_REFRESH_MS, folderEstimate, siteLastUsed } from "../lib/lastUsed.js";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-09T12:00:00Z");
const ago = (days) => new Date(NOW - days * DAY).toISOString();

test("how long ago, in words", () => {
	assert.equal(timeAgo(ago(0.2), NOW), "4 h ago");
	assert.equal(timeAgo(ago(1.5), NOW), "yesterday");
	assert.equal(timeAgo(ago(5), NOW), "5 days ago");
	assert.equal(timeAgo(ago(20), NOW), "2 weeks ago");
	assert.equal(timeAgo(ago(100), NOW), "3 months ago");
	assert.equal(timeAgo(ago(400), NOW), "over a year ago");
	assert.equal(timeAgo("", NOW), "");
	assert.equal(timeAgo("not a date", NOW), "");
});

test("unused: stopped, and 30 days or more", () => {
	assert.equal(idleDays({ lastUsed: { at: ago(31) } }, NOW), 31);
	assert.equal(idleDays({}, NOW), null);
	assert.equal(isIdle({ running: false, lastUsed: { at: ago(30) } }, NOW), true);
	assert.equal(isIdle({ running: false, lastUsed: { at: ago(29) } }, NOW), false);
	assert.equal(isIdle({ running: true, lastUsed: { at: ago(90) } }, NOW), false, "a running site is in use");
	assert.equal(isIdle({ running: false }, NOW), false, "not known is not unused");
});

test("the card line: only for stopped sites, with an estimate said so", () => {
	assert.equal(lastUsedLine({ running: true, lastUsed: { at: ago(3) } }, NOW).text, "");
	assert.equal(lastUsedLine({ running: false }, NOW).text, "");
	const line = lastUsedLine({ running: false, lastUsed: { at: ago(45), estimate: true } }, NOW);
	assert.equal(line.text, "used 6 weeks ago");
	assert.equal(line.idle, true);
	assert.match(line.title, /estimated/);
	assert.doesNotMatch(lastUsedLine({ running: false, lastUsed: { at: ago(2) } }, NOW).title, /estimated/);
});

test("the Unused filter shows only when a site is unused", () => {
	const old = new Date(Date.now() - 60 * DAY).toISOString();
	const fresh = new Date().toISOString();
	const sites = [
		{ domain: "old", running: false, lastUsed: { at: old } },
		{ domain: "new", running: false, lastUsed: { at: fresh } },
		{ domain: "up", running: true, lastUsed: { at: old } },
		{ domain: "boxed", running: false, status: "archive", lastUsed: { at: old } },
	];
	const stats = projectStats(sites);
	assert.equal(stats.idle, 1);
	assert.deepEqual(
		filterProjects(sites, "", "idle").map((site) => site.domain),
		["old"],
	);
	assert.ok(statusFilters(stats).some((item) => item.id === "idle" && item.label === "Unused" && /30 days/.test(item.hint)));
	assert.ok(!statusFilters(projectStats([sites[1]])).some((item) => item.id === "idle"));
	assert.ok(
		statusFilters(projectStats([sites[1]]), "idle").some((item) => item.id === "idle"),
		"kept while chosen",
	);
});

function tmp() {
	return fs.mkdtempSync(path.join(os.tmpdir(), "last-used-"));
}

test("a running site's time moves forward, at most every 10 minutes", () => {
	const dir = path.join(tmp(), "last-used");
	const now = Date.now();
	const first = siteLastUsed({ domain: "blog", running: true }, { dir, now });
	assert.equal(first.at, new Date(now).toISOString());
	assert.equal(first.estimate, false);
	const soon = siteLastUsed({ domain: "blog", running: true }, { dir, now: now + 60 * 1000 });
	assert.equal(Date.parse(soon.at) <= now + 1000, true, "not rewritten a minute later");
	const later = siteLastUsed({ domain: "blog", running: true }, { dir, now: now + RUNNING_REFRESH_MS + 1000 });
	assert.equal(later.at, new Date(now + RUNNING_REFRESH_MS + 1000).toISOString());
});

test("a stopped site keeps its time; one never seen gets an estimate from its folder", () => {
	const root = tmp();
	const dir = path.join(root, "last-used");
	const folder = path.join(root, "site");
	fs.mkdirSync(path.join(folder, "wp-content"), { recursive: true });
	const old = new Date(Date.now() - 50 * DAY);
	const newer = new Date(Date.now() - 40 * DAY);
	fs.utimesSync(path.join(folder, "wp-content"), newer, newer);
	fs.utimesSync(folder, old, old);
	assert.equal(Math.round(folderEstimate(folder) / 1000), Math.round(newer.getTime() / 1000));

	const guess = siteLastUsed({ domain: "blog", running: false, siteFolder: folder }, { dir });
	assert.equal(guess.estimate, true);
	assert.equal(Math.round(Date.parse(guess.at) / 1000), Math.round(newer.getTime() / 1000));
	assert.equal(fs.readFileSync(path.join(dir, "blog"), "utf8"), "estimate");

	// The shell empties the file on the next start or stop: a real time.
	fs.writeFileSync(path.join(dir, "blog"), "");
	assert.equal(siteLastUsed({ domain: "blog", running: false, siteFolder: folder }, { dir }).estimate, false);

	assert.deepEqual(siteLastUsed({ domain: "ghost", running: false, siteFolder: path.join(root, "none") }, { dir }), {
		at: "",
		estimate: false,
	});
	assert.deepEqual(siteLastUsed({ domain: "../x", running: true }, { dir }), { at: "", estimate: false });
	assert.equal(fs.existsSync(path.join(root, "x")), false);
});
