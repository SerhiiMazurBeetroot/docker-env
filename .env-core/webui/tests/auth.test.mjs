import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import {
	LEGACY_AUTH_COOKIE,
	SESSION_MAX_AGE_SECONDS,
	WEBUI_AUTH_COOKIE,
	authErrorResponse,
	bearerFromRequest,
	createSession,
	deleteSession,
	isAuthConfigured,
	isAuthorizedRequest,
	isCrossSiteWrite,
	readExpectedToken,
	sessionFromRequest,
	sessionIsValid,
	tokenMatches,
} from "../lib/auth.js";
import { makeEnvDir, withEnv } from "./helpers.mjs";

function request(headers = {}) {
	return new Request("http://localhost/api/projects", { headers });
}

test("tokenMatches compares exactly and in constant time", () => {
	assert.equal(tokenMatches("abc", "abc"), true);
	assert.equal(tokenMatches("abd", "abc"), false);
	assert.equal(tokenMatches("abcd", "abc"), false, "length differs");
	assert.equal(tokenMatches("", "abc"), false);
	assert.equal(tokenMatches("abc", ""), false, "empty expected never matches");
});

test("bearerFromRequest and sessionFromRequest read their own header", () => {
	assert.equal(bearerFromRequest(request({ authorization: "Bearer  tok-1 " })), "tok-1");
	assert.equal(bearerFromRequest(request({ authorization: "Basic xyz" })), "");
	assert.equal(sessionFromRequest(request({ cookie: `a=1; ${WEBUI_AUTH_COOKIE}=s%202` })), "s 2");
	assert.equal(sessionFromRequest(request({ cookie: `${WEBUI_AUTH_COOKIE}=%E0%A4%A` })), "", "malformed escape");
	assert.equal(sessionFromRequest(request({ cookie: `${LEGACY_AUTH_COOKIE}=secret` })), "", "the old token cookie");
	assert.equal(sessionFromRequest(request()), "");
});

test("WEBUI_TOKEN from the environment wins over settings.log", (t) => {
	const dir = makeEnvDir(t, { ".env-core/data/settings.log": "WEBUI_TOKEN=from-file\n" });
	withEnv(t, { ENV_DIR: dir, WEBUI_TOKEN: " from-env " });
	assert.equal(readExpectedToken(), "from-env");
});

test("settings.log is the fallback, quotes are stripped", (t) => {
	const dir = makeEnvDir(t, { ".env-core/data/settings.log": "ENV_MODE=development\nWEBUI_TOKEN='quoted'\n" });
	withEnv(t, { ENV_DIR: dir, WEBUI_TOKEN: null });
	assert.equal(readExpectedToken(), "quoted");
	assert.equal(isAuthConfigured(), true);
});

test("auth fails closed when no token is configured", (t) => {
	const dir = makeEnvDir(t);
	withEnv(t, { ENV_DIR: dir, WEBUI_TOKEN: null });
	assert.equal(isAuthConfigured(), false);
	assert.equal(isAuthorizedRequest(request()), false);
	assert.equal(isAuthorizedRequest(request({ authorization: "Bearer anything" })), false);
});

test("a configured token lets only matching requests in", (t) => {
	withEnv(t, { ENV_DIR: makeEnvDir(t), WEBUI_TOKEN: "secret" });
	const session = createSession("secret");
	assert.equal(isAuthorizedRequest(request({ authorization: "Bearer secret" })), true);
	assert.equal(isAuthorizedRequest(request({ cookie: `${WEBUI_AUTH_COOKIE}=${session}` })), true);
	assert.equal(isAuthorizedRequest(request({ authorization: "Bearer wrong" })), false);
	assert.equal(
		isAuthorizedRequest(request({ authorization: "Bearer wrong", cookie: `${WEBUI_AUTH_COOKIE}=${session}` })),
		false,
		"a wrong Bearer header is not rescued by a good cookie",
	);
	assert.equal(isAuthorizedRequest(request()), false);
});

test("the cookie holds a session id, never the token", (t) => {
	withEnv(t, { ENV_DIR: makeEnvDir(t), WEBUI_TOKEN: "secret" });
	assert.equal(isAuthorizedRequest(request({ cookie: `${WEBUI_AUTH_COOKIE}=secret` })), false);
	assert.equal(isAuthorizedRequest(request({ cookie: `${LEGACY_AUTH_COOKIE}=secret` })), false);
	const session = createSession("secret");
	assert.notEqual(session, "secret");
	assert.ok(session.length >= 40);
});

test("signing out ends the session, even for a copy of the cookie", (t) => {
	withEnv(t, { ENV_DIR: makeEnvDir(t), WEBUI_TOKEN: "secret" });
	const mine = createSession("secret");
	const other = createSession("secret");
	deleteSession(mine);
	assert.equal(sessionIsValid(mine, "secret"), false);
	assert.equal(sessionIsValid(other, "secret"), true, "other browsers stay signed in");
	deleteSession("");
	deleteSession("unknown");
	assert.equal(sessionIsValid(other, "secret"), true);
});

test("sessions end after 30 days, and when the token changes", (t) => {
	withEnv(t, { ENV_DIR: makeEnvDir(t), WEBUI_TOKEN: "secret" });
	const now = Date.now();
	const session = createSession("secret", now);
	assert.equal(sessionIsValid(session, "secret", now + SESSION_MAX_AGE_SECONDS * 1000 - 1), true);
	assert.equal(sessionIsValid(session, "secret", now + SESSION_MAX_AGE_SECONDS * 1000), false);
	assert.equal(sessionIsValid(session, "new-token", now), false);
});

test("the sessions file keeps only hashes and drops expired sessions", (t) => {
	const dir = makeEnvDir(t);
	withEnv(t, { ENV_DIR: dir, WEBUI_TOKEN: "secret" });
	const now = Date.now();
	createSession("secret", now - SESSION_MAX_AGE_SECONDS * 1000 - 1);
	const session = createSession("secret", now);
	const file = path.join(dir, ".env-core", "data", "webui-sessions.json");
	const text = fs.readFileSync(file, "utf8");
	assert.ok(!text.includes("secret"), "no token in the file");
	assert.ok(!text.includes(session), "no session id in the file");
	assert.equal(JSON.parse(text).sessions.length, 1, "the expired one was dropped");
	assert.equal(fs.statSync(file).mode & 0o077, 0, "readable by its owner only");
});

test("a broken sessions file signs nobody in and is replaced at the next sign-in", (t) => {
	const dir = makeEnvDir(t, { ".env-core/data/webui-sessions.json": "{not json" });
	withEnv(t, { ENV_DIR: dir, WEBUI_TOKEN: "secret" });
	assert.equal(sessionIsValid("anything", "secret"), false);
	assert.equal(sessionIsValid(createSession("secret"), "secret"), true);
});

function write(headers = {}, method = "POST") {
	return new Request("http://127.0.0.1:7777/api/projects", { method, headers: { host: "127.0.0.1:7777", ...headers } });
}

test("isCrossSiteWrite lets the Web UI's own writes and every read through", () => {
	assert.equal(isCrossSiteWrite(write({ origin: "http://127.0.0.1:7777", "content-type": "application/json" })), false);
	assert.equal(isCrossSiteWrite(write({ "sec-fetch-site": "same-origin", origin: "http://127.0.0.1:7777" })), false);
	assert.equal(isCrossSiteWrite(write({ "content-type": "application/octet-stream" })), false, "raw upload body");
	assert.equal(isCrossSiteWrite(write({})), false, "no Origin and no body: curl or the CLI");
	assert.equal(isCrossSiteWrite(write({ origin: "http://127.0.0.1:7007", "sec-fetch-site": "same-site" }, "GET")), false);
});

test("isCrossSiteWrite refuses writes from another origin, even another port of the same host", () => {
	assert.equal(isCrossSiteWrite(write({ origin: "http://127.0.0.1:7007" })), true, "same host, other port");
	assert.equal(isCrossSiteWrite(write({ origin: "https://evil.example" })), true);
	assert.equal(isCrossSiteWrite(write({ origin: "null" })), true, "sandboxed frame or file://");
	assert.equal(isCrossSiteWrite(write({ "sec-fetch-site": "same-site" })), true);
	assert.equal(isCrossSiteWrite(write({ "sec-fetch-site": "cross-site" })), true);
	assert.equal(isCrossSiteWrite(write({ origin: "http://127.0.0.1:7007" }, "DELETE")), true);
});

test("isCrossSiteWrite refuses form bodies, which a page can send without a preflight", () => {
	for (const type of ["text/plain", "text/plain;charset=UTF-8", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x"]) {
		assert.equal(isCrossSiteWrite(write({ "content-type": type })), true, type);
	}
});

test("isCrossSiteWrite does not check scripts that send a Bearer token", () => {
	assert.equal(isCrossSiteWrite(write({ authorization: "Bearer tok", "content-type": "text/plain" })), false);
});

test("authErrorResponse refuses a cross-site upload before the token check", async (t) => {
	withEnv(t, { ENV_DIR: makeEnvDir(t), WEBUI_TOKEN: "secret" });
	const cookie = `${WEBUI_AUTH_COOKIE}=${createSession("secret")}`;
	const denied = authErrorResponse(write({ cookie, origin: "http://127.0.0.1:7007" }));
	assert.equal(denied.status, 403);
	assert.equal((await denied.json()).ok, false);
	assert.equal(authErrorResponse(write({ cookie, origin: "http://127.0.0.1:7777" })), null);
});
