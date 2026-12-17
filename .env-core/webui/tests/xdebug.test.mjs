import assert from "node:assert/strict";
import test from "node:test";
import { XDEBUG_TYPES, xdebugOnInEnv, xdebugSupported } from "../app/lib/xdebug.js";
import { streamXdebugSet } from "../lib/cli/xdebug.js";
import { makeEnvDir, withEnv } from "./helpers.mjs";

test("Xdebug is for the PHP site types only", () => {
	for (const type of ["wordpress", "projects", "bedrock", "php", "laravel", "wordpress_nextjs"]) {
		assert.equal(xdebugSupported(type), true, type);
	}
	for (const type of ["nextjs", "nodejs_api", "directus", "directus_nextjs", "elasticsearch", "", undefined]) {
		assert.equal(xdebugSupported(type), false, String(type));
	}
	assert.equal(XDEBUG_TYPES.size, 6);
});

test("XDEBUG_MODE in .env: on unless missing, empty or off", () => {
	assert.equal(xdebugOnInEnv("PHP_VERSION=8.4\nXDEBUG_MODE=debug\n"), true);
	assert.equal(xdebugOnInEnv("XDEBUG_MODE='debug'"), true);
	assert.equal(xdebugOnInEnv('XDEBUG_MODE="debug,develop"\r\n'), true);
	assert.equal(xdebugOnInEnv("XDEBUG_MODE=off"), false);
	assert.equal(xdebugOnInEnv("XDEBUG_MODE='off'"), false);
	assert.equal(xdebugOnInEnv("XDEBUG_MODE="), false);
	assert.equal(xdebugOnInEnv("PHP_VERSION=8.4"), false);
	assert.equal(xdebugOnInEnv("# XDEBUG_MODE=debug"), false);
	assert.equal(xdebugOnInEnv(""), false);
});

test("turning Xdebug on or off checks the request before running anything", (t) => {
	const dir = makeEnvDir(t, {
		".env-core/data/instances.json": JSON.stringify({
			sites: [
				{ domain_name: "blog", type: "wordpress", domain_full: "dev.blog.local", status: "active" },
				{ domain_name: "shop", type: "nextjs", domain_full: "dev.shop.local", status: "active" },
			],
		}),
	});
	withEnv(t, { ENV_DIR: dir, DOCKER_ENV_DIR: dir });
	assert.equal(streamXdebugSet("../etc", "on").error.status, 400);
	assert.equal(streamXdebugSet("blog", "maybe").error.status, 400);
	assert.equal(streamXdebugSet("blog", undefined).error.status, 400);
	assert.equal(streamXdebugSet("missing", "on").error.status, 404);
	assert.match(streamXdebugSet("shop", "on").error.body.error, /PHP sites/);
});
