import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
	commitKind,
	commitSummary,
	commitText,
	daysAgo,
	isNewerVersion,
	isStale,
	noticeState,
	summaryText,
} from "../app/lib/envUpdate.js";
import { cleanApplyLog, envUpdateStatus, parseApplyResult, readEnvUpdate } from "../lib/envUpdate.js";

const commits = [
	{ hash: "a1", subject: "ADD | webui | Settings gets its own menu" },
	{ hash: "b2", subject: "FIX | sh | ports" },
	{ hash: "c3", subject: "FIX | webui | buttons" },
	{ hash: "d4", subject: "UPDATE | docs | wording" },
	{ hash: "e5", subject: "Merge pull request #9" },
];

test("commit titles are sorted into features, fixes and changes", () => {
	assert.equal(commitKind(commits[0].subject), "feature");
	assert.equal(commitKind(commits[1].subject), "fix");
	assert.equal(commitKind(commits[4].subject), "change");
	assert.deepEqual(commitSummary(commits), { features: 1, fixes: 2, changes: 2 });
	assert.equal(commitText(commits[0].subject), "Settings gets its own menu");
	assert.equal(commitText("Merge pull request #9"), "Merge pull request #9");
});

test("summary text reads like a sentence", () => {
	assert.equal(summaryText({ features: 1, fixes: 2, changes: 2 }), "1 feature, 2 fixes and 2 changes");
	assert.equal(summaryText({ features: 0, fixes: 1, changes: 0 }), "1 fix");
	assert.equal(summaryText({ features: 3, fixes: 0, changes: 1 }), "3 features and 1 change");
	assert.equal(summaryText({ features: 0, fixes: 0, changes: 0 }), "");
});

test("versions and dates", () => {
	assert.equal(isNewerVersion("3.1.0", "3.0.9"), true);
	assert.equal(isNewerVersion("3.0.0", "3.0.0"), false);
	assert.equal(isNewerVersion("3.0", "3.0.1"), false);
	const now = Date.parse("2026-12-04T12:00:00Z");
	assert.equal(daysAgo("2026-12-04T08:00:00Z", now), "today");
	assert.equal(daysAgo("2026-12-01T18:05:24Z", now), "2 days ago");
	assert.equal(daysAgo("2026-10-01T00:00:00Z", now), "2 months ago");
	assert.equal(daysAgo("", now), "");
	assert.equal(isStale({ checkedAt: "2026-12-04T00:00:00Z" }, now), false);
	assert.equal(isStale({ checkedAt: "2026-12-02T00:00:00Z" }, now), true);
	assert.equal(isStale(null, now), true);
});

test("notice: update available and a newer release", () => {
	const notice = noticeState({
		current: "3.0.0",
		behind: 5,
		commits,
		repo: "owner/docker-env",
		release: { tag: "3.1.0", url: "https://example.test/r", date: "", summary: "Big one." },
	});
	assert.equal(notice.available, true);
	assert.equal(notice.summary, "1 feature, 2 fixes and 2 changes");
	assert.equal(notice.releaseIsNew, true);
	assert.equal(notice.releasesUrl, "https://github.com/owner/docker-env/releases");
});

test("notice: up to date, no release, not loaded yet", () => {
	const notice = noticeState({ current: "3.0.0", behind: 0, commits: [], release: {} });
	assert.equal(notice.available, false);
	assert.equal(notice.release, null);
	assert.equal(notice.releasesUrl, "");
	assert.equal(noticeState(null).ready, false);
});

test("apply output: result line and log", () => {
	const stdout = "\u001b[32mCode updated\u001b[0m\nENV_UPDATE_RESULT:{\"from\":\"a\",\"to\":\"b\",\"restart\":\"rebuild\"}\n";
	assert.deepEqual(parseApplyResult(stdout), { from: "a", to: "b", restart: "rebuild" });
	assert.equal(parseApplyResult("no marker"), null);
	assert.equal(cleanApplyLog(stdout, ""), "Code updated");
});

test("status: a fresh saved file is used without running a check", async () => {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docker-env-update-"));
	process.env.ENV_UPDATE_FILE = path.join(dir, "env-update.json");
	const saved = { checkedAt: new Date().toISOString(), current: "3.0.0", behind: 0 };
	fs.writeFileSync(process.env.ENV_UPDATE_FILE, JSON.stringify(saved));
	assert.deepEqual(readEnvUpdate(), saved);
	assert.deepEqual(await envUpdateStatus(), saved);
	fs.writeFileSync(process.env.ENV_UPDATE_FILE, "not json");
	assert.equal(readEnvUpdate(), null);
	delete process.env.ENV_UPDATE_FILE;
});
