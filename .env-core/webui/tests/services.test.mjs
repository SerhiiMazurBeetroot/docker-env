import assert from "node:assert/strict";
import test from "node:test";
import { serviceChange } from "../app/lib/services.js";
import { extraHostsForSite, hostsStatusFor } from "../lib/hostsFile.js";
import { streamServiceSet } from "../lib/cli/services.js";
import { savedServices, servicesComposeFile } from "../lib/siteServices.js";
import { makeEnvDir, withEnv } from "./helpers.mjs";

const SAVED = JSON.stringify({
	services: { "blog-memcached": {}, "blog-adminer": {} },
	"x-docker-env": {
		memcached: {},
		adminer: { key: "DOMAIN_ADMINER", host: "dev.blog.local.adminer", url: "https://dev.blog.local.adminer/?server=blog-mysql" },
	},
});

function env(t, files) {
	const dir = makeEnvDir(t, files);
	withEnv(t, { ENV_DIR: dir, DOCKER_ENV_DIR: dir });
}

test("a change becomes CLI arguments; anything else is refused", () => {
	assert.deepEqual(serviceChange({ service: "minio", on: true }), ["minio", "on"]);
	assert.deepEqual(serviceChange({ service: "minio", on: false }), ["minio", "off"]);
	for (const bad of [null, {}, { service: "minio" }, { service: "minio", on: "on" }, { service: "a; ls", on: true }, { service: "--x", on: true }]) {
		assert.equal(serviceChange(bad), null, JSON.stringify(bad));
	}
});

test("saved services are read from data/services", (t) => {
	env(t, { ".env-core/data/services/blog.compose.yml": SAVED, ".env-core/data/services/bad.compose.yml": "{" });
	const none = { names: [], links: [] };
	const saved = savedServices("blog");
	assert.deepEqual(saved.names, ["blog-memcached", "blog-adminer"]);
	assert.deepEqual(saved.links.map((item) => item.key), ["DOMAIN_ADMINER"], "only the ones with a page");
	assert.deepEqual(savedServices("shop"), none);
	assert.deepEqual(savedServices("bad"), none);
	assert.deepEqual(savedServices("../services/blog"), none);
	assert.equal(servicesComposeFile("shop"), "");
});

test("their host names belong to the site's extras", (t) => {
	env(t, { ".env-core/data/services/blog.compose.yml": SAVED });
	assert.deepEqual(extraHostsForSite("php", "dev.blog.local", "blog"), [{ key: "DOMAIN_ADMINER", host: "dev.blog.local.adminer" }]);
	assert.deepEqual(extraHostsForSite("php", "dev.shop.local", "shop"), []);
	const status = hostsStatusFor("php", "dev.blog.local", new Set(["dev.blog.local"]), true, "blog");
	assert.equal(status.action, "add");
	assert.equal(status.extrasComplete, false);
});

test("setting a service checks the request before running anything", (t) => {
	env(t, { ".env-core/data/instances.json": JSON.stringify({ sites: [] }) });
	assert.equal(streamServiceSet("../etc", { service: "minio", on: true }).error.status, 400);
	assert.equal(streamServiceSet("blog", { service: "minio" }).error.status, 400);
	assert.equal(streamServiceSet("missing", { service: "minio", on: true }).error.status, 404);
});
