import assert from "node:assert/strict";
import test from "node:test";
import { GIT_ACTIONS, readGitStatus, streamGitAction } from "../lib/cli/git.js";
import { gitBlocked, gitSummary } from "../app/lib/git.js";

test("only fetch, pull and push run", () => {
	assert.deepEqual([...GIT_ACTIONS].sort(), ["fetch", "pull", "push"]);
	assert.equal(streamGitAction("blog", "status").error.status, 404);
	assert.equal(streamGitAction("blog", "reset").error.status, 404);
	assert.equal(streamGitAction("../blog", "push").error.status, 400);
	assert.equal(streamGitAction("blog;rm", "pull").error.status, 400);
});

test("status checks the domain before running anything", async () => {
	assert.equal((await readGitStatus("../blog")).status, 400);
});

test("the summary says what to do next", () => {
	assert.equal(gitSummary(null), "");
	assert.equal(gitSummary({ repo: false }), "Not a Git repository");
	assert.equal(gitSummary({ repo: true, detached: true }), "Detached HEAD");
	assert.equal(gitSummary({ repo: true, branch: "main", upstream: "" }), "main · not pushed yet");
	assert.equal(gitSummary({ repo: true, branch: "main", upstream: "origin/main", ahead: 0, behind: 0, fetchedAt: 1 }), "main · up to date");
	assert.equal(gitSummary({ repo: true, branch: "main", upstream: "origin/main", ahead: 0, behind: 0, fetchedAt: null }), "main · not fetched yet");
	assert.equal(gitSummary({ repo: true, branch: "main", upstream: "origin/main", ahead: 2, behind: 1 }), "main · 2 to push · 1 to pull");
});

test("push to GitHub or GitLab waits for a token; fetch and pull do not", () => {
	const info = { repo: true, remote: "origin", protocol: "https", provider: "github", tokenSaved: false, branch: "main", upstream: "origin/main", changed: 0 };
	assert.match(gitBlocked(info, "push"), /needs a token/);
	assert.equal(gitBlocked(info, "fetch"), "");
	assert.equal(gitBlocked(info, "pull"), "");
	assert.equal(gitBlocked({ ...info, tokenSaved: true }, "push"), "");
	assert.equal(gitBlocked({ ...info, provider: "other" }, "push"), "");
});
