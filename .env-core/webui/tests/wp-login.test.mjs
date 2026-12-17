import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import { hasOneClickAdmin } from "../app/lib/projects.js";
import { LOGIN_SCRIPT, createWpLogin, loginUrl, newLoginToken, wordpressContainer, wordpressCore } from "../lib/wpLogin.js";
import { makeEnvDir, withEnv } from "./helpers.mjs";

test("a token is random and only its hash is stored", () => {
	const a = newLoginToken();
	const b = newLoginToken();
	assert.match(a.token, /^[a-f0-9]{64}$/);
	assert.notEqual(a.token, b.token);
	assert.equal(a.hash, crypto.createHash("sha256").update(a.token).digest("hex"));
	assert.equal(loginUrl("dev.blog.local", a.token), `https://dev.blog.local/docker-env-login.php?token=${a.token}`);
});

test("the login script checks, uses up and expires the token", () => {
	assert.match(LOGIN_SCRIPT, /preg_match\('\/\^\[a-f0-9\]\{64\}\$\/'/);
	assert.match(LOGIN_SCRIPT, /hash\('sha256', \$token\)/);
	assert.match(LOGIN_SCRIPT, /delete_transient\(\$key\)/);
	assert.match(LOGIN_SCRIPT, /wp_set_auth_cookie\(\$user_id, false\)/);
	const signIn = LOGIN_SCRIPT.indexOf("wp_set_auth_cookie");
	const unlink = LOGIN_SCRIPT.indexOf("@unlink(__FILE__)");
	assert.ok(unlink > signIn, "the script deletes itself, after the sign-in");
	assert.ok(unlink < LOGIN_SCRIPT.indexOf("wp_safe_redirect"), "and before the redirect");
	assert.ok(LOGIN_SCRIPT.indexOf("wp_die(") < unlink, "a bad or expired link does not delete it");
	assert.doesNotMatch(LOGIN_SCRIPT, /\$\{/, "no template placeholders left in the PHP");
});

test("the WordPress container comes from the snapshot, else the naming rule", () => {
	const snapshot = { projects: [{ domain: "blog", services: [{ service: "blog-mysql", name: "blog-mysql" }, { service: "blog-wordpress", name: "blog-wordpress" }] }] };
	assert.equal(wordpressContainer("blog", snapshot), "blog-wordpress");
	assert.equal(wordpressContainer("shop", snapshot), "shop-wordpress");
	const bedrock = { projects: [{ domain: "b1", services: [{ service: "b1-mysql", name: "b1-mysql" }, { service: "b1-bedrock", name: "b1-bedrock" }] }] };
	assert.equal(wordpressContainer("b1", bedrock, "bedrock"), "b1-bedrock");
	assert.equal(wordpressContainer("b2", bedrock, "bedrock"), "b2-bedrock");
});

test("Bedrock signs in through its WordPress core folder, web/wp", () => {
	assert.equal(hasOneClickAdmin("bedrock"), true);
	assert.equal(hasOneClickAdmin("wordpress"), true);
	assert.equal(hasOneClickAdmin("nextjs"), false);
	const core = wordpressCore("bedrock");
	assert.equal(core.service, "bedrock");
	assert.equal(core.dir, "/var/www/html/web/wp", "Composer's core folder, which Bedrock's .gitignore leaves out");
	assert.equal(loginUrl("dev.b1.local", "t", core.urlPath), "https://dev.b1.local/wp/docker-env-login.php?token=t");
	assert.equal(wordpressCore("wordpress").dir, "/var/www/html");
	assert.equal(wordpressCore("nextjs"), null);
});

test("only WordPress sites, and known ones", async (t) => {
	const dir = makeEnvDir(t, {
		".env-core/data/instances.json": JSON.stringify({ sites: [{ domain_name: "app", domain_full: "dev.app.local", project_type: "nextjs" }] }),
	});
	withEnv(t, { ENV_DIR: dir, DOCKER_ENV_DIR: dir });
	assert.equal((await createWpLogin("../x")).status, 400);
	assert.equal((await createWpLogin("nope")).status, 404);
	const app = await createWpLogin("app");
	assert.equal(app.status, 400);
	assert.match(app.body.error, /WordPress and Bedrock/);
});
