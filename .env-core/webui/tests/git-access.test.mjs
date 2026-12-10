import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { makeEnvDir, withEnv } from "./helpers.mjs";
import { checkGitToken, clearGitToken, gitAccessView, isSafeGitToken, readSetting, saveGitToken } from "../lib/gitAccess.js";

const GOOD = "ghp_abcdefghijklmnopqrstuvwxyz0123456789";

function setup(t, text) {
	const dir = makeEnvDir(t, { ".env-core/data/settings.log": text });
	withEnv(t, { ENV_DIR: dir, DOCKER_ENV_DIR: null });
	return path.join(dir, ".env-core/data/settings.log");
}

// A provider that answers with STATUS (and a login), or a network that is down.
function fakeFetch(status, body = { login: "octo" }) {
	const calls = [];
	const impl = async (url, options) => {
		calls.push({ url, headers: options.headers });
		if (status === "down") throw new Error("offline");
		return { status, ok: status >= 200 && status < 300, json: async () => body };
	};
	impl.calls = calls;
	return impl;
}

test("tokens are one line of token characters", () => {
	assert.equal(isSafeGitToken(GOOD), true);
	assert.equal(isSafeGitToken("glpat-AbC_123.xyz-9"), true);
	assert.equal(isSafeGitToken("short"), false);
	assert.equal(isSafeGitToken(`${GOOD}\nWEBUI_TOKEN=x`), false);
	assert.equal(isSafeGitToken(`${GOOD} extra`), false);
	assert.equal(isSafeGitToken(null), false);
});

test("a checked token is saved; other settings stay; the view never holds it", async (t) => {
	const file = setup(t, "WEBUI_TOKEN=keep\nTOKEN_GITHUB=old_token_value_1234\nENV_THEME=dark\nTOKEN_GITHUB=duplicate_value_99\n");
	const fetchImpl = fakeFetch(200);
	const result = await saveGitToken("github", ` ${GOOD} `, fetchImpl);
	assert.equal(result.status, 200);
	assert.equal(result.body.login, "octo");
	assert.equal(fetchImpl.calls[0].url, "https://api.github.com/user");
	assert.equal(fetchImpl.calls[0].headers.Authorization, `Bearer ${GOOD}`);

	const text = fs.readFileSync(file, "utf8");
	assert.equal(text, `WEBUI_TOKEN=keep\nTOKEN_GITHUB=${GOOD}\nENV_THEME=dark\n`);
	assert.equal(fs.statSync(file).mode & 0o777, 0o600);
	assert.equal(readSetting("TOKEN_GITHUB", text.split("\n")), GOOD);

	assert.deepEqual(gitAccessView(), { github: { saved: true, ending: "6789" }, gitlab: { saved: false, ending: "" } });
	assert.equal(JSON.stringify(result.body).includes(GOOD), false);
});

test("a refused token is not saved; a bad one is not even sent", async (t) => {
	const file = setup(t, "TOKEN_GITLAB=glpat-keep_this_one\n");
	const refused = await saveGitToken("gitlab", "glpat-wrong_token_value", fakeFetch(401));
	assert.equal(refused.status, 400);
	assert.match(refused.body.error, /GitLab did not accept/);
	assert.equal(fs.readFileSync(file, "utf8"), "TOKEN_GITLAB=glpat-keep_this_one\n");

	const fetchImpl = fakeFetch(200);
	assert.equal((await saveGitToken("gitlab", "two words here", fetchImpl)).status, 400);
	assert.equal((await saveGitToken("bitbucket", GOOD, fetchImpl)).status, 400);
	assert.equal(fetchImpl.calls.length, 0);
});

test("GitLab is asked with its own header; unreachable still saves, with a warning", async (t) => {
	const file = setup(t, "");
	const fetchImpl = fakeFetch(200, { username: "tanuki" });
	assert.deepEqual(await checkGitToken("gitlab", "glpat-abcdefghijkl", fetchImpl), { ok: true, login: "tanuki" });
	assert.equal(fetchImpl.calls[0].url, "https://gitlab.com/api/v4/user");
	assert.equal(fetchImpl.calls[0].headers["PRIVATE-TOKEN"], "glpat-abcdefghijkl");

	const result = await saveGitToken("gitlab", "glpat-abcdefghijkl", fakeFetch("down"));
	assert.equal(result.status, 200);
	assert.match(result.body.warning, /could not be reached/);
	assert.equal(fs.readFileSync(file, "utf8"), "TOKEN_GITLAB=glpat-abcdefghijkl\n");
});

test("remove takes the token out and nothing else", (t) => {
	const file = setup(t, `WEBUI_TOKEN=keep\nTOKEN_GITHUB=${GOOD}\n`);
	const result = clearGitToken("github");
	assert.equal(result.status, 200);
	assert.equal(result.body.access.github.saved, false);
	assert.equal(fs.readFileSync(file, "utf8"), "WEBUI_TOKEN=keep\n");
	assert.equal(clearGitToken("nope").status, 400);
});
