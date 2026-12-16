	assert.equal(streamProjectAction("install", "a;rm -rf /").error.status, 400, "install is known; a hostile domain is refused");
	assert.equal(streamProjectAction("explode", "shop").error.status, 404, "an unknown action is refused");import assert from "node:assert/strict";
import test from "node:test";
import { readDatabaseInfo } from "../lib/cli/database.js";
import { readSiteVersions } from "../lib/cli/versions.js";
import { streamProjectAction } from "../lib/cli/actions.js";
import { readInstanceSites } from "../lib/listSnapshot.js";
import { parseEnvValues, siteDumpDir } from "../lib/siteFiles.js";
import { makeEnvDir, withEnv } from "./helpers.mjs";

const instances = JSON.stringify({
	sites: [
		{ domain_name: "blog", domain_full: "dev.blog.local", project_type: "wordpress", db_type: "MYSQL", db_name: "db", versions: { PHP_VERSION: "8.3", WP_VERSION: "7.0.4" } },
		{ domain_name: "app", domain_full: "dev.app.local", project_type: "nextjs", db_type: "0", db_name: "db" },
		{ domain_name: "shop", domain_full: "dev.shop.local", project_type: "laravel", db_type: "MYSQL", db_name: "db", install: "failed" },
	],
});

test("env values: quotes stripped, references and other keys left out", () => {
	assert.deepEqual(parseEnvValues("WP_VERSION='7.0.4'\nPHP_VERSION=\"8.3\"\nNODE_VERSION=${X}\nOTHER=1\n", ["WP_VERSION", "PHP_VERSION", "NODE_VERSION"]), {
		WP_VERSION: "7.0.4",
		PHP_VERSION: "8.3",
	});
});

test("versions come from instances.json, or the .env for an older row", async (t) => {
	const dir = makeEnvDir(t, {
		".env-core/data/instances.json": instances,
		"nextjs/dev.app.local/docker/.env": "NODE_VERSION=22\n",
	});
	withEnv(t, { ENV_DIR: dir, DOCKER_ENV_DIR: dir });

	const blog = await readSiteVersions("blog");
	assert.equal(blog.status, 200);
	assert.deepEqual(blog.body.rows.map((row) => [row.key, row.current]), [["PHP_VERSION", "8.3"], ["WP_VERSION", "7.0.4"]]);
	assert.equal(blog.body.hasDatabase, true);

	const app = await readSiteVersions("app");
	assert.deepEqual(app.body.rows.map((row) => [row.key, row.current]), [["NODE_VERSION", "22"]]);
	assert.equal(app.body.hasDatabase, false);

	assert.equal((await readSiteVersions("nope")).status, 404);
});

test("database info is read from disk, without the CLI", async (t) => {
	const dir = makeEnvDir(t, {
		".env-core/data/instances.json": instances,
		"wordpress/dev.blog.local/wp-database/dump-db-2026-12-01-101500.sql": "x",
		"wordpress/dev.blog.local/wp-database/notes.txt": "x",
	});
	withEnv(t, { ENV_DIR: dir, DOCKER_ENV_DIR: dir });

	const blog = await readDatabaseInfo("blog");
	assert.equal(blog.body.dbType, "MYSQL");
	assert.equal(blog.body.dbName, "db");
	assert.equal(blog.body.dir, siteDumpDir({ type: "wordpress", domainFull: "dev.blog.local" }));
	assert.deepEqual(blog.body.files.map((file) => file.name), ["dump-db-2026-12-01-101500.sql"]);

	const app = await readDatabaseInfo("app");
	assert.equal(app.body.dbType, "");
	assert.deepEqual(app.body.files, []);
});

test("a create whose install failed is marked for Retry install", (t) => {
	const dir = makeEnvDir(t, { ".env-core/data/instances.json": instances });
	withEnv(t, { ENV_DIR: dir, DOCKER_ENV_DIR: dir });

	const failed = Object.fromEntries(readInstanceSites().map((row) => [row.domain, row.installFailed]));
	assert.deepEqual(failed, { blog: false, app: false, shop: true });
});

test("install is a site action, and its guard still rejects shell input", () => {
	assert.equal(streamProjectAction("install", "a;rm -rf /").error.status, 400, "install is known; a hostile domain is refused");
	assert.equal(streamProjectAction("explode", "shop").error.status, 404, "an unknown action is refused");
});
