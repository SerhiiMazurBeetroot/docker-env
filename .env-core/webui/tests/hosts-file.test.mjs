import assert from "node:assert/strict";
import test from "node:test";
import { applyHostsExtras, extraHostsForType, hostsStatusFor, hostTokenSet, rewriteHosts } from "../lib/hostsFile.js";

const WP_EXTRAS = ["dev.blog.local.phpmyadmin", "dev.blog.local.mail"];

test("extra hosts per site type", () => {
	assert.deepEqual(
		extraHostsForType("wordpress", "dev.blog.local").map((item) => item.host),
		WP_EXTRAS
	);
	assert.deepEqual(
		extraHostsForType("directus_nextjs", "dev.cms.local").map((item) => item.key),
		["DOMAIN_ADMIN", "DOMAIN_DB"]
	);
	assert.deepEqual(extraHostsForType("nextjs", "dev.app.local"), [], "a type with no extras");
	assert.deepEqual(extraHostsForType("wordpress", ""), [], "no address, no extras");
});

test("add puts the extras on the site's own line and keeps its comment", () => {
	const text = "127.0.0.1 localhost\n127.0.0.1 dev.blog.local # mine\n";
	assert.equal(
		rewriteHosts(text, "add", "dev.blog.local", WP_EXTRAS),
		"127.0.0.1 localhost\n127.0.0.1 dev.blog.local dev.blog.local.phpmyadmin dev.blog.local.mail # mine\n"
	);
});

test("add appends a line for a site that has none, and runs only once", () => {
	const text = "127.0.0.1 localhost\n# 127.0.0.1 dev.blog.local\n";
	const once = rewriteHosts(text, "add", "dev.blog.local", WP_EXTRAS);
	assert.equal(once, `${text}127.0.0.1 dev.blog.local dev.blog.local.phpmyadmin dev.blog.local.mail\n`, "a commented-out line does not count");
	assert.equal(rewriteHosts(once, "add", "dev.blog.local", WP_EXTRAS), once, "a second add changes nothing");
});

test("rem takes the extras off and leaves the site and other lines", () => {
	const text = "127.0.0.1 localhost\n127.0.0.1 dev.blog.local dev.blog.local.phpmyadmin dev.blog.local.mail\n10.0.0.1 other.local";
	assert.equal(
		rewriteHosts(text, "rem", "dev.blog.local", WP_EXTRAS),
		"127.0.0.1 localhost\n127.0.0.1 dev.blog.local\n10.0.0.1 other.local",
		"no trailing newline is added when there was none"
	);
	const absent = "127.0.0.1 localhost\n";
	assert.equal(rewriteHosts(absent, "rem", "dev.blog.local", WP_EXTRAS), absent, "a site with no line is left alone");
});

test("host tokens: names only, lower case, comments ignored", () => {
	const tokens = hostTokenSet("127.0.0.1 Dev.Blog.Local x # y z\n# 1.2.3.4 gone\n\n");
	assert.deepEqual([...tokens].sort(), ["dev.blog.local", "x"]);
});

test("hosts status says which action the site's hosts button offers", () => {
	const partial = hostsStatusFor("wordpress", "dev.blog.local", hostTokenSet("127.0.0.1 dev.blog.local dev.blog.local.phpmyadmin"), true);
	assert.equal(partial.site, true);
	assert.deepEqual(
		partial.extras.map((item) => [item.host, item.present]),
		[
			["dev.blog.local.phpmyadmin", true],
			["dev.blog.local.mail", false],
		]
	);
	assert.equal(partial.extrasComplete, false);
	assert.equal(partial.extrasAny, true);
	assert.equal(partial.action, "add");

	const full = hostsStatusFor("wordpress", "dev.blog.local", hostTokenSet(`127.0.0.1 dev.blog.local ${WP_EXTRAS.join(" ")}`), true);
	assert.equal(full.action, "rem");

	assert.equal(hostsStatusFor("wordpress", "dev.blog.local", new Set(), false).action, "", "an unreadable file offers nothing");

	const plain = hostsStatusFor("nextjs", "dev.app.local", new Set(), true);
	assert.equal(plain.site, false);
	assert.equal(plain.extrasWanted, false);
});

test("applying extras needs a known site and a type that has extras", async () => {
	assert.deepEqual(await applyHostsExtras("add", "ghost", undefined), { ok: false, log: "Unknown project ghost" });
	assert.deepEqual(await applyHostsExtras("add", "app", { domain: "app", domainFull: "dev.app.local", type: "nextjs" }), {
		ok: true,
		log: "No extra hosts for nextjs",
	});
});
