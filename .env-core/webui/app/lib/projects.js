import { IDLE_DAYS, isIdle } from "./lastUsed.js";

export const URL_LABELS = {
	DOMAIN_FULL: "Site",
	DOMAIN_FRONT: "Frontend",
	DOMAIN_ADMIN: "Admin",
	DOMAIN_DB: "Database",
	DOMAIN_MAIL: "Mail",
	DOMAIN_KIBANA: "Kibana",
	DOMAIN_LOGSTASH: "Logstash",
};

// Type badges. The first pair is for the dark and neon grounds; `light:`
// swaps in a darker text and a slightly stronger tint on the white panels.
// Class strings stay literal so Tailwind keeps them.
const TYPE_TONES = {
	php: "bg-sky-400/15 text-sky-300 light:bg-sky-500/15 light:text-sky-800",
	wordpress: "bg-blue-400/15 text-blue-300 light:bg-blue-500/15 light:text-blue-800",
	wordpressnextjs: "bg-indigo-400/15 text-indigo-300 light:bg-indigo-500/15 light:text-indigo-800",
	wp: "bg-blue-400/15 text-blue-300 light:bg-blue-500/15 light:text-blue-800",
	laravel: "bg-rose-400/15 text-rose-300 light:bg-rose-500/15 light:text-rose-800",
	nextjs: "bg-zinc-400/15 text-zinc-200 light:bg-zinc-500/15 light:text-zinc-800",
	nodejs: "bg-lime-400/15 text-lime-300 light:bg-lime-500/20 light:text-lime-800",
	nodejsapi: "bg-emerald-400/15 text-emerald-300 light:bg-emerald-500/15 light:text-emerald-800",
	directus: "bg-violet-400/15 text-violet-300 light:bg-violet-500/15 light:text-violet-800",
	directusnextjs: "bg-violet-400/15 text-violet-300 light:bg-violet-500/15 light:text-violet-800",
	elastic: "bg-amber-400/15 text-amber-300 light:bg-amber-500/20 light:text-amber-800",
	elasticsearch: "bg-amber-400/15 text-amber-300 light:bg-amber-500/20 light:text-amber-800",
	bedrock: "bg-cyan-400/15 text-cyan-300 light:bg-cyan-500/15 light:text-cyan-800",
};

// The same colors as a soft gradient start, for a card that wears its type (Links
// favorites): bg-gradient-to-br + this + a via/to of the panel.
const TYPE_WASHES = {
	php: "from-sky-400/[0.14] light:from-sky-500/[0.12]",
	wordpress: "from-blue-400/[0.14] light:from-blue-500/[0.12]",
	wordpressnextjs: "from-indigo-400/[0.14] light:from-indigo-500/[0.12]",
	wp: "from-blue-400/[0.14] light:from-blue-500/[0.12]",
	laravel: "from-rose-400/[0.14] light:from-rose-500/[0.12]",
	nextjs: "from-zinc-300/[0.12] light:from-zinc-500/[0.12]",
	nodejs: "from-lime-400/[0.14] light:from-lime-500/[0.14]",
	nodejsapi: "from-emerald-400/[0.14] light:from-emerald-500/[0.12]",
	directus: "from-violet-400/[0.14] light:from-violet-500/[0.12]",
	directusnextjs: "from-violet-400/[0.14] light:from-violet-500/[0.12]",
	elastic: "from-amber-400/[0.14] light:from-amber-500/[0.14]",
	elasticsearch: "from-amber-400/[0.14] light:from-amber-500/[0.14]",
	bedrock: "from-cyan-400/[0.14] light:from-cyan-500/[0.12]",
};

export function typeWash(type) {
	const key = String(type || "")
		.toLowerCase()
		.replace(/[\s_-]/g, "");
	return TYPE_WASHES[key] || "from-fg/[0.06]";
}

export function typeTone(type) {
	const key = String(type || "")
		.toLowerCase()
		.replace(/[\s_-]/g, "");
	return TYPE_TONES[key] || "bg-fg/10 text-muted";
}

export function projectUrls(project) {
	if (project.urls && project.urls.length) {
		return project.urls;
	}
	if (project.url) {
		return [{ key: "DOMAIN_FULL", url: project.url }];
	}
	return [];
}

// Sites with a database get a phpMyAdmin or pgAdmin link (DOMAIN_DB), running or not.
export function projectHasDatabase(project) {
	return projectUrls(project || {}).some((item) => item.key === "DOMAIN_DB");
}

const DOZZLE_DEFAULT_URL = "http://127.0.0.1:7007";
const PROJECT_FILTER_KEY = "docker-env-project-filter";
const PROJECT_QUERY_KEY = "docker-env-project-query";
const PROJECT_TYPES_KEY = "docker-env-project-types";
// Every status filter button (statusFilters below), so each one can be picked and kept.
const PROJECT_FILTERS = new Set(["all", "running", "building", "stopped", "idle", "archived", "unmanaged"]);

export function readProjectFilter() {
	try {
		const value = localStorage.getItem(PROJECT_FILTER_KEY);
		return PROJECT_FILTERS.has(value) ? value : "all";
	} catch (err) {
		return "all";
	}
}

export function writeProjectFilter(filter) {
	try {
		localStorage.setItem(PROJECT_FILTER_KEY, PROJECT_FILTERS.has(filter) ? filter : "all");
	} catch (err) {
		// ignore
	}
}

export function readProjectQuery() {
	try {
		return localStorage.getItem(PROJECT_QUERY_KEY) || "";
	} catch (err) {
		return "";
	}
}

export function writeProjectQuery(query) {
	try {
		localStorage.setItem(PROJECT_QUERY_KEY, query);
	} catch (err) {
		// ignore
	}
}

// Selected type chips. Stored as a JSON array; anything unreadable means "all types".
export function readProjectTypeFilter() {
	try {
		const parsed = JSON.parse(localStorage.getItem(PROJECT_TYPES_KEY) || "[]");
		return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
	} catch (err) {
		return [];
	}
}

export function writeProjectTypeFilter(types) {
	try {
		localStorage.setItem(PROJECT_TYPES_KEY, JSON.stringify(types || []));
	} catch (err) {
		// ignore
	}
}

// Sites per type, for the chip counts: [{ type, count }] sorted by type name.
export function projectTypeCounts(projects) {
	const counts = new Map();
	for (const project of projects || []) {
		const type = String(project?.type || "").trim();
		if (type) counts.set(type, (counts.get(type) || 0) + 1);
	}
	return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([type, count]) => ({ type, count }));
}

export function projectTypes(projects) {
	const seen = new Set();
	for (const project of projects || []) {
		const type = String(project?.type || "").trim();
		if (type) seen.add(type);
	}
	return [...seen].sort((a, b) => a.localeCompare(b));
}

// Sections for the "Group by type" view: [{ type, guide, items }] sorted by type name.
export function groupProjectsByType(projects) {
	const groups = new Map();
	for (const project of projects || []) {
		const type = String(project.type || "unknown");
		if (!groups.has(type)) groups.set(type, []);
		groups.get(type).push(project);
	}
	return [...groups.entries()]
		.sort((a, b) => a[0].localeCompare(b[0]))
		.map(([type, items]) => ({
			type,
			guide: items.find((item) => item.guide)?.guide || "",
			items,
		}));
}

export function bulkTargets(projects, action, scope) {
	const typeFilter = scope && !["all", "running", "stopped"].includes(scope) ? scope : "";
	return (projects || []).filter((project) => {
		if (isBuilding(project)) return false;
		if (typeFilter && project.type !== typeFilter) return false;
		if (action === "stop") return !!project.running;
		if (action === "start") return !project.running;
		return false;
	});
}

export function dozzleBaseUrl(system) {
	const service = (system || []).find((item) => item.id === "dozzle");
	const url = service?.urls?.find((item) => item.url)?.url;
	return String(url || DOZZLE_DEFAULT_URL).replace(/\/$/, "");
}

export function dozzleContainerUrl(container, base) {
	const root = String(base || DOZZLE_DEFAULT_URL).replace(/\/$/, "");
	if (!container) return root;
	return `${root}/show?name=${encodeURIComponent(container)}`;
}

export function serviceKind(item) {
	const state = String(item?.state || "").toLowerCase();
	const health = String(item?.health || "").toLowerCase();
	const status = String(item?.status || "").toLowerCase();

	if (state === "restarting" || status.includes("restarting")) return "restarting";
	if (health === "unhealthy" || status.includes("(unhealthy)")) return "unhealthy";
	if (state === "created" || state === "starting" || health === "starting") return "starting";
	if (state === "running" || item?.running) return "running";
	if (state === "paused") return "paused";
	if (state === "missing" || !state) return "missing";
	return "stopped";
}

export function projectKind(project) {
	if (isBuilding(project)) return "building";
	// A container stopped on its own and is still down (lib/crashes.js).
	if (project?.crash && !project.crash.running) return "crashed";
	const services = project?.services || [];
	if (services.some((item) => serviceKind(item) === "unhealthy")) return "unhealthy";
	if (services.some((item) => serviceKind(item) === "restarting")) return "restarting";
	if (project?.running) return "running";
	return "stopped";
}

// `types`: selected type chips. Empty means every type. A selected type with no sites
// left (a deleted site, a stale saved choice) simply matches nothing on its own.
export function filterProjects(projects, query, filter, types = []) {
	const list = projects || [];
	const needle = query.trim().toLowerCase();
	const wanted = new Set(types || []);
	return list.filter((project) => {
		if (wanted.size && !wanted.has(project.type)) return false;
		if (filter === "running" && (!project.running || isBuilding(project))) return false;
		if (filter === "stopped" && (project.running || isBuilding(project) || isArchived(project))) return false;
		if (filter === "building" && !isBuilding(project)) return false;
		if (filter === "archived" && !isArchived(project)) return false;
		if (filter === "idle" && (!isIdle(project) || isArchived(project))) return false;
		if (!needle) return true;
		const services = (project.services || []).map((item) => `${item.service || ""} ${item.name || ""}`).join(" ");
		const hay = `${project.domain} ${project.domainFull || ""} ${project.type || ""} ${services}`.toLowerCase();
		return hay.includes(needle);
	});
}

function isBuilding(project) {
	return String(project?.status || "").toLowerCase() === "building";
}

function isArchived(project) {
	return String(project?.status || "").toLowerCase() === "archive";
}

export function projectStats(projects) {
	const list = projects || [];
	return {
		total: list.length,
		running: list.filter((item) => item.running && !isBuilding(item) && !isArchived(item)).length,
		building: list.filter((item) => isBuilding(item)).length,
		stopped: list.filter((item) => !item.running && !isBuilding(item) && !isArchived(item)).length,
		archived: list.filter((item) => isArchived(item)).length,
		idle: list.filter((item) => isIdle(item) && !isArchived(item)).length,
	};
}

// Status options for the toolbar. Building and Archived only show when a site is in that
// state, or when one is the saved choice, so it can always be switched off again.
const STATUS_LABELS = {
	all: "All",
	running: "Running",
	building: "Building",
	stopped: "Stopped",
	archived: "Archived",
	idle: "Unused",
	unmanaged: "Not managed",
};

// The Status buttons. Building, Archived and Unused show only while a site is in that state.
// Not managed (containers no site owns, see lib/unmanaged.js) shows only while there are
// some; alert marks it when any of them runs, since those can hold ports and hosts.
// unmanaged: the snapshot's groups.
export function statusFilters(stats, current = "all", unmanaged = []) {
	const counts = stats || {};
	const groups = Array.isArray(unmanaged) ? unmanaged : [];
	const list = ["all", "running", "building", "stopped", "idle", "archived"]
		.filter((id) => !(id === "building" || id === "archived" || id === "idle") || (counts[id] || 0) > 0 || current === id)
		.map((id) => ({
			id,
			label: STATUS_LABELS[id],
			count: id === "all" ? counts.total || 0 : counts[id] || 0,
			hint: id === "idle" ? `Stopped, and not started or stopped for ${IDLE_DAYS} days or more` : "",
		}));
	if (groups.length || current === "unmanaged") {
		list.push({
			id: "unmanaged",
			label: STATUS_LABELS.unmanaged,
			count: groups.length,
			alert: groups.some((group) => group.running),
			hint: "Containers on docker-env's network or folders that no site owns",
		});
	}
	return list;
}

// The toolbar shows the common statuses as buttons and the rest in a More menu, so new
// ones never push it onto a second line.
const MAIN_STATUSES = ["all", "running", "stopped"];

// statusFilters' list split in two: { main, more }. `picked` is the More entry in use, if any.
export function splitStatusFilters(list, current = "all") {
	const main = list.filter((item) => MAIN_STATUSES.includes(item.id));
	const more = list.filter((item) => !MAIN_STATUSES.includes(item.id));
	return { main, more, picked: more.find((item) => item.id === current) || null };
}

// Unmanaged groups matching the search box: group, folder, container or image names.
export function filterUnmanaged(groups, query = "") {
	const text = String(query || "")
		.trim()
		.toLowerCase();
	const list = Array.isArray(groups) ? groups : [];
	if (!text) return list;
	return list.filter((group) =>
		[group.id, group.relDir, group.dir, ...(group.containers || []).flatMap((item) => [item.name, item.image])]
			.filter(Boolean)
			.some((value) => String(value).toLowerCase().includes(text)),
	);
}

// Text on the Type button: "All types", the one picked type, or "3 types".
export function typeFilterLabel(activeTypes = []) {
	if (!activeTypes.length) return "All types";
	if (activeTypes.length === 1) return activeTypes[0];
	return `${activeTypes.length} types`;
}

// One removable chip per active filter, for the "Showing X of Y" line.
export function activeFilterChips({ filter = "all", types = [], query = "" } = {}) {
	const chips = [];
	if (filter && filter !== "all") chips.push({ key: "status", label: STATUS_LABELS[filter] || filter });
	for (const type of types) chips.push({ key: `type:${type}`, label: type });
	const text = String(query || "").trim();
	if (text) chips.push({ key: "query", label: `“${text}”` });
	return chips;
}

// "PHP 8.5 · WordPress 7.1.5" for a card, from a site's versions.
const VERSION_LABELS = [
	["PHP_VERSION", "PHP"],
	["WP_VERSION", "WordPress"],
	["NODE_VERSION", "Node.js"],
	["NEXTJS_VERSION", "Next.js"],
	["DIRECTUS_VERSION", "Directus"],
	["ELASTIC_VERSION", "Elasticsearch"],
	["LARAVEL_VERSION", "Laravel"],
];

export function versionSummary(versions) {
	if (!versions || typeof versions !== "object") return "";
	return VERSION_LABELS.filter(([key]) => versions[key])
		.map(([key, label]) => `${label} ${versions[key]}`)
		.join(" · ");
}

// Short initials for a site's type tile on the card.
const TYPE_INITIALS = {
	wordpress: "WP",
	projects: "WP",
	bedrock: "BR",
	php: "PHP",
	nextjs: "N",
	directus: "D",
	elasticsearch: "ES",
	laravel: "L",
	nodejs_api: "API",
	directus_nextjs: "DN",
	wordpress_nextjs: "WN",
};

export function typeInitials(type) {
	const key = String(type || "").toLowerCase();
	return TYPE_INITIALS[key] || key.slice(0, 2).toUpperCase() || "?";
}

// The card's meta line: versions without the type's own name, which the tile already
// shows. WordPress: "7.1.5 · PHP 8.5"; Next.js: "Node.js 22".
const OWN_VERSION = {
	wordpress: "WP_VERSION",
	projects: "WP_VERSION",
	directus: "DIRECTUS_VERSION",
	elasticsearch: "ELASTIC_VERSION",
	laravel: "LARAVEL_VERSION",
};

export function versionMeta(type, versions) {
	if (!versions || typeof versions !== "object") return "";
	const own = OWN_VERSION[String(type || "").toLowerCase()];
	const parts = own && versions[own] ? [versions[own]] : [];
	for (const [key, label] of VERSION_LABELS) {
		if (key !== own && versions[key]) parts.push(`${label} ${versions[key]}`);
	}
	return parts.join(" · ");
}
