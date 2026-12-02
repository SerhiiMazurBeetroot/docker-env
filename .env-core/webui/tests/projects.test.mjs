import assert from "node:assert/strict";
import test from "node:test";
import { activeFilterChips, filterProjects, groupProjectsByType, projectHasDatabase, projectTypeCounts, statusFilters, typeFilterLabel } from "../app/lib/projects.js";

const SITES = [
	{ domain: "blog", type: "wordpress", running: true },
	{ domain: "shop", type: "wordpress", running: false },
	{ domain: "front", type: "nextjs", running: true },
	{ domain: "cms", type: "directus", running: false },
];

const domains = (list) => list.map((item) => item.domain);

test("projectTypeCounts counts sites per type, sorted by name", () => {
	assert.deepEqual(projectTypeCounts(SITES), [
		{ type: "directus", count: 1 },
		{ type: "nextjs", count: 1 },
		{ type: "wordpress", count: 2 },
	]);
	assert.deepEqual(projectTypeCounts(null), []);
});

test("no selected types shows every type", () => {
	assert.deepEqual(domains(filterProjects(SITES, "", "all", [])), ["blog", "shop", "front", "cms"]);
	assert.deepEqual(domains(filterProjects(SITES, "", "all")), ["blog", "shop", "front", "cms"]);
});

test("selected types narrow the list and can be combined", () => {
	assert.deepEqual(domains(filterProjects(SITES, "", "all", ["wordpress"])), ["blog", "shop"]);
	assert.deepEqual(domains(filterProjects(SITES, "", "all", ["nextjs", "directus"])), ["front", "cms"]);
});

test("type chips combine with the status filter and search", () => {
	assert.deepEqual(domains(filterProjects(SITES, "", "running", ["wordpress"])), ["blog"]);
	assert.deepEqual(domains(filterProjects(SITES, "", "stopped", ["wordpress"])), ["shop"]);
	assert.deepEqual(domains(filterProjects(SITES, "sho", "all", ["wordpress"])), ["shop"]);
	assert.deepEqual(domains(filterProjects(SITES, "blog", "all", ["nextjs"])), []);
});

test("groupProjectsByType makes one sorted section per type with its guide", () => {
	const sites = [...SITES, { domain: "docs", type: "nextjs", guide: "/docs/projects/nextjs" }];
	const groups = groupProjectsByType(sites);
	assert.deepEqual(
		groups.map((group) => [group.type, domains(group.items), group.guide]),
		[
			["directus", ["cms"], ""],
			["nextjs", ["front", "docs"], "/docs/projects/nextjs"],
			["wordpress", ["blog", "shop"], ""],
		],
	);
	assert.deepEqual(groupProjectsByType([]), []);
});

test("projectHasDatabase follows the database admin link, running or not", () => {
	const db = { key: "DOMAIN_DB", url: "https://dev.blog.local.phpmyadmin" };
	assert.equal(projectHasDatabase({ urls: [{ key: "DOMAIN_FULL", url: "https://dev.blog.local" }, db] }), true);
	assert.equal(projectHasDatabase({ running: false, urls: [db] }), true);
	assert.equal(projectHasDatabase({ url: "https://dev.php.local" }), false);
	assert.equal(projectHasDatabase({ urls: [] }), false);
	assert.equal(projectHasDatabase(null), false);
});

test("statusFilters hides Building and Archived until they apply", () => {
	const stats = { total: 3, running: 1, building: 0, stopped: 2, archived: 0 };
	assert.deepEqual(
		statusFilters(stats).map((item) => [item.id, item.count]),
		[["all", 3], ["running", 1], ["stopped", 2]],
	);
	assert.deepEqual(
		statusFilters({ ...stats, building: 1 }).map((item) => item.id),
		["all", "running", "building", "stopped"],
	);
	assert.deepEqual(
		statusFilters(stats, "archived").map((item) => [item.id, item.count]),
		[["all", 3], ["running", 1], ["stopped", 2], ["archived", 0]],
		"a saved choice stays visible so it can be switched off",
	);
	assert.deepEqual(statusFilters(null).map((item) => item.count), [0, 0, 0]);
});

test("typeFilterLabel names the selection", () => {
	assert.equal(typeFilterLabel([]), "All types");
	assert.equal(typeFilterLabel(["wordpress"]), "wordpress");
	assert.equal(typeFilterLabel(["wordpress", "php", "nextjs"]), "3 types");
});

test("activeFilterChips lists every filter that hides sites", () => {
	assert.deepEqual(activeFilterChips({}), []);
	assert.deepEqual(activeFilterChips({ filter: "all", types: [], query: "  " }), []);
	assert.deepEqual(activeFilterChips({ filter: "running", types: ["wordpress", "php"], query: " blog " }), [
		{ key: "status", label: "Running" },
		{ key: "type:wordpress", label: "wordpress" },
		{ key: "type:php", label: "php" },
		{ key: "query", label: "“blog”" },
	]);
});
