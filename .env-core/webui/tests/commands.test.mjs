import assert from "node:assert/strict";
import test from "node:test";
import { isSafeCommandName, streamSiteCommand } from "../lib/cli/commands.js";
import { makeEnvDir, withEnv } from "./helpers.mjs";
import { buildCommands, matchCommands, sitePath, withRecent, RECENT_LIMIT } from "../app/lib/commands.js";

const DB = [
	{ key: "DOMAIN_FULL", url: "https://x" },
	{ key: "DOMAIN_DB", url: "https://db" },
];
const projects = [
	{ domain: "wp-test", type: "wordpress", running: true, urls: DB },
	{ domain: "php-test", type: "php", running: false, urls: [{ key: "DOMAIN_FULL", url: "https://y" }] },
	{ domain: "test-next", type: "nextjs", running: true, share: { url: "https://a.trycloudflare.com" }, urls: [] },
	{ domain: "elastic-test", type: "elastic", running: false, urls: [] },
];
const commands = buildCommands({ projects, features: {} });
const ids = (list) => list.map((command) => command.id);
const first = (query, recent) => matchCommands(commands, query, recent)[0]?.id;

test("site paths", () => {
	assert.equal(sitePath("wp-test"), "/?site=wp-test");
	assert.equal(sitePath("wp-test", "database"), "/?site=wp-test&tab=database");
});

test("actions follow each site's state and type", () => {
	const all = ids(commands);
	assert.ok(all.includes("run:restart:wp-test") && all.includes("run:stop:wp-test") && !all.includes("run:start:wp-test"));
	assert.ok(all.includes("run:start:php-test") && !all.includes("run:stop:php-test"));
	assert.ok(all.includes("run:share:wp-test"), "a running site can be shared");
	assert.ok(!all.includes("run:share:php-test"), "a stopped site can not");
	assert.ok(all.includes("run:unshare:test-next") && !all.includes("run:share:test-next"));
	assert.ok(all.includes("run:snapshot:wp-test"), "running, with a database");
	assert.ok(all.includes("run:snapshot:php-test"), "no database: works stopped");
	assert.ok(!all.includes("run:snapshot:elastic-test"), "Elasticsearch has no snapshots");
	assert.ok(all.includes("tab:database:wp-test") && !all.includes("tab:database:php-test"));
	assert.ok(!all.includes("tab:snapshots:elastic-test"));
	assert.ok(!all.some((id) => id.startsWith("run:delete")), "no delete from the palette");
});

test("Retry install is offered only while a running site's install failed", () => {
	const site = (fields) => ({ domain: "shop", type: "laravel", running: true, ...fields });
	const offered = (project) => ids(buildCommands({ projects: [project] })).includes("run:install:shop");
	assert.ok(offered(site({ installFailed: true })));
	assert.ok(!offered(site({ installFailed: false })), "an install that did not fail");
	assert.ok(!offered(site({ installFailed: true, running: false })), "a stopped site has to start first");
});

test("pages switched off are not listed", () => {
	assert.ok(!ids(commands).includes("page:updates"));
	assert.ok(ids(buildCommands({ projects: [], features: { updates: true } })).includes("page:updates"));
});

test("typed words find the command", () => {
	assert.equal(first("restart wp-test"), "run:restart:wp-test");
	assert.equal(first("wp-test restart"), "run:restart:wp-test", "any word order");
	assert.equal(first("share wp"), "run:share:wp-test");
	assert.equal(first("snapshot php-test"), "run:snapshot:php-test");
	assert.equal(first("settings alerts"), "settings:alerts");
	assert.equal(first("alerts"), "settings:alerts");
	assert.equal(first("git access"), "settings:git", "an old section name still finds it");
	assert.equal(first("settings logs"), "settings:console");
	assert.equal(first("wp-test"), "site:wp-test", "the site itself before its tabs and actions");
	assert.equal(first("wp-test db"), "tab:database:wp-test", "keywords count");
	assert.equal(first("system"), "page:system");
	assert.equal(first("new site"), "page:new-site");
	assert.deepEqual(matchCommands(commands, "nothing-like-this"), []);
	assert.ok(ids(matchCommands(commands, "test")).includes("site:wp-test"), "inside a dashed name");
});

test("recent commands: first with nothing typed, and a little higher when typed", () => {
	const recent = ["run:restart:wp-test", "settings:alerts", "gone:command"];
	const empty = matchCommands(commands, "", recent);
	assert.deepEqual(ids(empty.slice(0, 2)), ["run:restart:wp-test", "settings:alerts"], "unknown ids are skipped");
	assert.equal(empty[0].group, "Recent");
	assert.ok(!ids(empty.slice(2)).includes("settings:alerts"), "not listed twice");
	assert.equal(first("wp-test", ["run:restart:wp-test"]), "site:wp-test", "a recent action does not beat an exact site");
	assert.equal(first("test", ["site:php-test"]), "site:php-test");
});

test("the recent list keeps the newest few, without repeats", () => {
	let list = [];
	for (let i = 0; i < 10; i += 1) list = withRecent(list, `c${i}`);
	assert.equal(list.length, RECENT_LIMIT);
	assert.equal(list[0], "c9");
	assert.deepEqual(withRecent(["a", "b", "c"], "c"), ["c", "a", "b"]);
});

test("Settings → License is in the palette only when the license feature is on (PRO, or developer mode waiting for its license)", () => {
	assert.ok(!ids(buildCommands({ projects: [], features: {} })).includes("settings:license"));
	assert.ok(ids(buildCommands({ projects: [], features: { license: true } })).includes("settings:license"));
	assert.ok(ids(buildCommands({ projects: [], features: {} })).includes("settings:git"));
});

test("Updates sections are in the palette only with the updates feature (developer mode)", () => {
	assert.ok(!ids(buildCommands({ projects: [], features: {} })).includes("updates:npm"));
	const dev = ids(buildCommands({ projects: [], features: { updates: true } }));
	assert.ok(dev.includes("page:updates") && dev.includes("updates:npm"));
	assert.ok(!dev.includes("updates:overview"), "Overview is the page itself");
});

test("a running site's own commands are actions, found by name, words of the name and site", () => {
	const siteCommands = {
		"wp-test": [
			{ name: "reset-db", run: "wp db reset --yes (+1 more)" },
			{ name: "flush", run: "wp cache flush" },
		],
		"php-test": [{ name: "lint", run: "composer lint" }],
		"gone-site": [{ name: "x", run: "x" }],
	};
	const own = buildCommands({ projects, features: {}, siteCommands });
	const reset = own.find((command) => command.id === "run:command:reset-db:wp-test");
	assert.deepEqual(reset.run, { action: "command", name: "reset-db", domain: "wp-test" });
	assert.equal(reset.title, "Run reset-db on wp-test");
	assert.equal(reset.hint, "wp db reset --yes (+1 more)");
	assert.equal(reset.group, "Actions");
	assert.equal(matchCommands(own, "flush wp-test")[0].id, "run:command:flush:wp-test");
	assert.equal(matchCommands(own, "run reset-db")[0].id, "run:command:reset-db:wp-test");
	assert.ok(!ids(own).some((id) => id.includes("lint")), "a stopped site has to start first");
	assert.ok(!ids(own).some((id) => id.includes("gone-site")));
	assert.equal(own.length, commands.length + 2, "nothing else changes");
});

test("running a command checks the request before running anything", (t) => {
	const dir = makeEnvDir(t, { ".env-core/data/instances.json": JSON.stringify({ sites: [] }) });
	withEnv(t, { ENV_DIR: dir, DOCKER_ENV_DIR: dir });
	assert.ok(isSafeCommandName("reset_db-2"));
	for (const bad of ["", "-x", "a b", "a;b", "$(x)", "2x", null, undefined, ["a"], "a".repeat(65)]) {
		assert.ok(!isSafeCommandName(bad), String(bad));
	}
	assert.equal(streamSiteCommand("../etc", "flush").error.status, 400);
	assert.equal(streamSiteCommand("blog", "a; ls").error.status, 400);
	assert.equal(streamSiteCommand("missing", "flush").error.status, 404);
});
