import assert from "node:assert/strict";
import test from "node:test";
import {
	activeFilterChips,
	filterProjects,
	filterUnmanaged,
	groupProjectsByType,
	projectHasDatabase,
	projectTypeCounts,
	readProjectFilter,
	splitStatusFilters,
	statusFilters,
	typeFilterLabel,
	writeProjectFilter,
} from "../app/lib/projects.js";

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
		[
			["all", 3],
			["running", 1],
			["stopped", 2],
		],
	);
	assert.deepEqual(
		statusFilters({ ...stats, building: 1 }).map((item) => item.id),
		["all", "running", "building", "stopped"],
	);
	assert.deepEqual(
		statusFilters(stats, "archived").map((item) => [item.id, item.count]),
		[
			["all", 3],
			["running", 1],
			["stopped", 2],
			["archived", 0],
		],
		"a saved choice stays visible so it can be switched off",
	);
	assert.deepEqual(
		statusFilters(null).map((item) => item.count),
		[0, 0, 0],
	);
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

test("statusFilters adds Not managed only while such containers exist", () => {
	const stats = { total: 2, running: 1, stopped: 1 };
	assert.equal(
		statusFilters(stats).some((item) => item.id === "unmanaged"),
		false,
	);
	const groups = [
		{ id: "a", running: false },
		{ id: "b", running: true },
	];
	assert.deepEqual(statusFilters(stats, "all", groups).at(-1), {
		id: "unmanaged",
		label: "Not managed",
		count: 2,
		alert: true,
		hint: "Containers on docker-env's network or folders that no site owns",
	});
	assert.equal(statusFilters(stats, "all", [{ id: "a", running: false }]).at(-1).alert, false);
	// Still shown while picked, so the empty list can say so.
	assert.deepEqual(statusFilters(stats, "unmanaged", []).at(-1), {
		id: "unmanaged",
		label: "Not managed",
		count: 0,
		alert: false,
		hint: "Containers on docker-env's network or folders that no site owns",
	});
});

test("filterUnmanaged searches group, folder, container and image names", () => {
	const groups = [
		{ id: "wf_dev", relDir: "directus/wf-stage", containers: [{ name: "db-dev", image: "postgres:17-alpine" }] },
		{ id: "signal-desk", relDir: "signal-desk/docker", containers: [{ name: "signal-desk-directus", image: "directus/directus:11" }] },
	];
	assert.equal(filterUnmanaged(groups, "").length, 2);
	assert.deepEqual(
		filterUnmanaged(groups, "POSTGRES").map((g) => g.id),
		["wf_dev"],
	);
	assert.deepEqual(
		filterUnmanaged(groups, "wf-stage").map((g) => g.id),
		["wf_dev"],
	);
	assert.deepEqual(
		filterUnmanaged(groups, "directus").map((g) => g.id),
		["wf_dev", "signal-desk"],
	);
	assert.deepEqual(filterUnmanaged(null, "x"), []);
});

test("card meta line and type tile", async () => {
	const { versionMeta, typeInitials } = await import("../app/lib/projects.js");
	assert.equal(versionMeta("wordpress", { PHP_VERSION: "8.5", WP_VERSION: "7.1.5" }), "7.1.5 · PHP 8.5");
	assert.equal(versionMeta("nextjs", { NODE_VERSION: "22" }), "Node.js 22");
	assert.equal(versionMeta("directus", { DIRECTUS_VERSION: "12.7.0" }), "12.7.0");
	assert.equal(versionMeta("php", null), "");
	assert.equal(typeInitials("wordpress"), "WP");
	assert.equal(typeInitials("elasticsearch"), "ES");
	assert.equal(typeInitials("custom"), "CU");
});

test("type logos for the card tiles", async () => {
	const { typeLogo } = await import("../app/lib/typeLogos.js");
	for (const type of ["wordpress", "projects", "bedrock", "php", "nextjs", "directus", "elasticsearch", "laravel"]) {
		const logo = typeLogo(type);
		assert.ok(logo?.name, type);
		assert.match(logo.path, /^M[\d.\s,a-zA-Z-]+$/, `${type} has an SVG path`);
	}
	assert.equal(typeLogo("projects").name, "WordPress");
	assert.equal(typeLogo("nodejs_api"), null, "types without a logo keep their initials");
});

// Every Status button can be picked: the filter is the saved value, so one missing from
// the saved list would click back to "all" (as Not managed and Unused once did).
test("every status filter button is kept when picked", () => {
	const store = new Map();
	globalThis.localStorage = {
		getItem: (key) => (store.has(key) ? store.get(key) : null),
		setItem: (key, value) => store.set(key, String(value)),
	};
	try {
		const stats = { total: 3, running: 1, building: 1, stopped: 1, idle: 1, archived: 1 };
		const buttons = statusFilters(stats, "all", [{ running: true }]).map((item) => item.id);
		assert.deepEqual(buttons, ["all", "running", "building", "stopped", "idle", "archived", "unmanaged"]);
		for (const id of buttons) {
			writeProjectFilter(id);
			assert.equal(readProjectFilter(), id, id);
		}
		writeProjectFilter("nonsense");
		assert.equal(readProjectFilter(), "all");
	} finally {
		delete globalThis.localStorage;
	}
});

// All, Running and Stopped stay buttons; the rest go in More, which names the one picked.
test("splitStatusFilters keeps three buttons and moves the rest into More", () => {
	const stats = { total: 5, running: 1, stopped: 4, building: 1, idle: 2, archived: 1 };
	const list = statusFilters(stats, "all", [{ running: true }]);
	const { main, more, picked } = splitStatusFilters(list, "all");
	assert.deepEqual(
		main.map((item) => item.id),
		["all", "running", "stopped"],
	);
	assert.deepEqual(
		more.map((item) => item.id),
		["building", "idle", "archived", "unmanaged"],
	);
	assert.equal(picked, null);
	assert.equal(splitStatusFilters(list, "idle").picked.label, "Unused");
	// Nothing rare to show: no More menu at all.
	assert.deepEqual(splitStatusFilters(statusFilters({ total: 1, stopped: 1 }), "all").more, []);
});
