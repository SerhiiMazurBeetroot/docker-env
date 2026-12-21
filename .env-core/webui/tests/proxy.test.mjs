import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server.js";
import { createSession } from "../lib/auth.js";
import { proxy } from "../proxy.js";
import { makeEnvDir, withEnv } from "./helpers.mjs";

function call(pathname, headers = {}, method = "GET") {
	return proxy(new NextRequest(`http://localhost${pathname}`, { method, headers }));
}

// NextResponse.next() carries this header; redirects and JSON errors do not.
function passed(response) {
	return response.headers.get("x-middleware-next") === "1";
}

test("without a token, API calls get 503 and pages go to /login", (t) => {
	withEnv(t, { ENV_DIR: makeEnvDir(t), WEBUI_TOKEN: null });

	const api = call("/api/projects");
	assert.equal(api.status, 503);

	const page = call("/settings");
	assert.equal(page.status, 307);
	assert.equal(new URL(page.headers.get("location")).pathname, "/login");
	assert.equal(new URL(page.headers.get("location")).searchParams.get("from"), "/settings");
});

test("public paths stay open without a token", (t) => {
	withEnv(t, { ENV_DIR: makeEnvDir(t), WEBUI_TOKEN: null });
	for (const pathname of ["/login", "/api/health", "/api/auth/login", "/docs", "/docs/web-ui", "/icon.svg"]) {
		assert.ok(passed(call(pathname)), pathname);
	}
});

test("with a token, a wrong or missing token gets 401", (t) => {
	withEnv(t, { WEBUI_TOKEN: "secret" });
	assert.equal(call("/api/projects").status, 401);
	assert.equal(call("/api/projects", { authorization: "Bearer nope" }).status, 401);
});

test("the right token passes for API and pages", (t) => {
	withEnv(t, { ENV_DIR: makeEnvDir(t), WEBUI_TOKEN: "secret" });
	assert.ok(passed(call("/api/projects", { authorization: "Bearer secret" })));
	assert.ok(passed(call("/", { cookie: `docker_env_webui_session=${createSession("secret")}` })));
	assert.equal(call("/", { cookie: "docker_env_webui_token=secret" }).status, 307, "the old token cookie is not read");
});

test("an API write from another local port is refused even with a valid cookie", (t) => {
	withEnv(t, { ENV_DIR: makeEnvDir(t), WEBUI_TOKEN: "secret" });
	const cookie = `docker_env_webui_session=${createSession("secret")}`;
	const fromDozzle = { cookie, host: "localhost", origin: "http://localhost:7007", "content-type": "text/plain" };
	assert.equal(call("/api/projects/a.local/delete", fromDozzle, "POST").status, 403);
	assert.equal(call("/api/auth/logout", { host: "localhost", origin: "http://localhost:7007" }, "POST").status, 403);

	const own = { cookie, host: "localhost", origin: "http://localhost", "content-type": "application/json" };
	assert.ok(passed(call("/api/projects/a.local/delete", own, "POST")));
	assert.ok(passed(call("/api/auth/login", { host: "localhost", origin: "http://localhost" }, "POST")));
});

test("pages and reads are not affected by the write check", (t) => {
	withEnv(t, { ENV_DIR: makeEnvDir(t), WEBUI_TOKEN: "secret" });
	const cookie = `docker_env_webui_session=${createSession("secret")}`;
	assert.ok(passed(call("/api/projects", { cookie, origin: "http://localhost:7007", "sec-fetch-site": "same-site" })));
});
