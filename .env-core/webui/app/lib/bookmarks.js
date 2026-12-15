// The Bookmarks page in the browser: sites and bookmarks as one kind of "item", favorites,
// the most used, search, and the palette's "Open …" commands. Bookmarks, favorites and
// open counts are kept on the server (lib/bookmarks.js).
import { projectUrls } from "./projects.js";

export const BOOKMARKS_HREF = "/?view=bookmarks";
export const MOST_USED = 5;

// The id a site's opens are counted under, and its favorite key.
export function siteKey(domain) {
	return `site:${domain}`;
}

export function bookmarkKey(id) {
	return `bookmark:${id}`;
}

function time(value) {
	const at = Date.parse(value || "");
	return Number.isFinite(at) ? at : 0;
}

// "http://localhost:8096/" -> "localhost:8096"; keeps a path when there is one.
export function shortUrl(url) {
	try {
		const parsed = new URL(url);
		const rest = `${parsed.pathname === "/" ? "" : parsed.pathname}${parsed.search}`;
		return `${parsed.host}${rest}`;
	} catch {
		return String(url || "");
	}
}

/*
 * Sites, most opened first: opens counted here (Bookmarks page, site cards, palette), then
 * the latest of the last open and the last start or stop. Archived sites and sites
 * without an address are left out.
 */
export function rankSites(projects, opens = {}, limit = Infinity) {
	return (projects || [])
		.filter((project) => project?.domain && project.url && project.status !== "archived")
		.map((project) => {
			const open = opens[siteKey(project.domain)];
			return { project, count: open?.count || 0, recent: Math.max(time(open?.at), time(project.lastUsed?.at)) };
		})
		.sort((a, b) => b.count - a.count || b.recent - a.recent || a.project.domain.localeCompare(b.project.domain))
		.slice(0, limit)
		.map((item) => ({ ...item.project, opens: item.count }));
}

// A site's extra addresses: admin and database tools.
export function siteExtraUrls(project) {
	const labels = { DOMAIN_ADMIN: "Admin", DOMAIN_DB: "DB" };
	return projectUrls(project || {})
		.filter((item) => labels[item.key])
		.map((item) => ({ label: labels[item.key], url: item.url }));
}

/*
 * One row or card of the Bookmarks page, the same shape for a site and a bookmark:
 *   key        favorite key ("site:<domain>" / "bookmark:<id>")
 *   openId     what an open is counted under
 *   openable   false for a stopped site (its address would not answer)
 */
export function siteItem(project, opens = {}, favorites = [], siteGroups = {}) {
	const key = siteKey(project.domain);
	return {
		key,
		kind: "site",
		openId: key,
		name: project.domain,
		url: project.url,
		address: shortUrl(project.url),
		type: project.type || "",
		running: Boolean(project.running),
		openable: Boolean(project.running && project.url),
		opens: opens[key]?.count || 0,
		openedAt: opens[key]?.at || "",
		lastUsedAt: project.lastUsed?.at || "",
		group: siteGroups[project.domain] || "",
		favorite: favorites.includes(key),
		extras: siteExtraUrls(project),
		project,
	};
}

/*
 * `containers`: { "<bookmark id>": { container, project, app } } for bookmarks a running container
 * serves. `docker` is that, or { container } from when the bookmark was added from Docker
 * (running: false), or null.
 */
export function bookmarkItem(bookmark, opens = {}, favorites = [], containers = {}) {
	const key = bookmarkKey(bookmark.id);
	const live = containers[bookmark.id];
	const docker = live ? { ...live, running: true } : bookmark.container ? { container: bookmark.container, project: "", app: "", running: false } : null;
	return {
		key,
		kind: "bookmark",
		openId: bookmark.id,
		name: bookmark.name,
		url: bookmark.url,
		address: shortUrl(bookmark.url),
		group: bookmark.group || "",
		app: docker?.app || "",
		docker,
		openable: true,
		opens: opens[bookmark.id]?.count || 0,
		openedAt: opens[bookmark.id]?.at || "",
		favorite: favorites.includes(key),
		extras: [],
		bookmark,
	};
}

/*
 * Everything the page shows, from the site list and the saved bookmarks:
 *   favorites  starred sites and bookmarks, in your order
 *   mostUsed   the MOST_USED most opened that are not favorites
 *   sites      every site, most opened first
 *   bookmarks      every bookmark, in saved order
 *   groups     [{ name, items }]: your groups in your order, sites first in each
 *   loose      { sites, bookmarks } in no group of yours
 */
export function buildLauncher({ projects = [], bookmarks = [], opens = {}, favorites = [], containers = {}, groups = [], siteGroups = {} } = {}) {
	const sites = rankSites(projects, opens).map((project) => siteItem(project, opens, favorites, siteGroups));
	const linkItems = (bookmarks || []).map((bookmark) => bookmarkItem(bookmark, opens, favorites, containers));
	const names = [...(groups || [])];
	for (const item of [...sites, ...linkItems]) if (item.group && !names.includes(item.group)) names.push(item.group);
	const grouped = names
		.map((name) => ({ name, items: [...sites, ...linkItems].filter((item) => item.group === name) }))
		.filter((group) => group.items.length);
	const byKey = new Map([...sites, ...linkItems].map((item) => [item.key, item]));
	const mostUsed = [...sites, ...linkItems]
		.filter((item) => !item.favorite && item.opens > 0)
		.sort((a, b) => b.opens - a.opens || time(b.openedAt) - time(a.openedAt))
		.slice(0, MOST_USED);
	return {
		favorites: favorites.map((key) => byKey.get(key)).filter(Boolean),
		mostUsed,
		sites,
		bookmarks: linkItems,
		groups: grouped,
		loose: { sites: sites.filter((item) => !item.group), bookmarks: linkItems.filter((item) => !item.group) },
	};
}

// ---------------------------------------------------------------------------
// Filter chips: All, your groups, then ones made from what is there: Running, each
// Docker Compose project, each site type. Only chips with something in them.
// ---------------------------------------------------------------------------

export const ALL = "all";

/*
 * [{ id, label, kind: "all" | "group" | "running" | "docker" | "type", count }].
 * `isUp(item)`: true for a running site or a bookmark that answers.
 */
export function buildFilters(page, { isUp = (item) => item.running, typeLabel = (type) => type } = {}) {
	const items = [...page.sites, ...page.bookmarks];
	const filters = [{ id: ALL, label: "All", kind: "all", count: items.length }];
	for (const group of page.groups) filters.push({ id: `group:${group.name}`, label: group.name, kind: "group", count: group.items.length });
	const running = items.filter(isUp).length;
	if (running && running < items.length) filters.push({ id: "running", label: "Running", kind: "running", count: running });
	const projects = new Map();
	for (const item of page.bookmarks) {
		const project = item.docker?.project;
		if (project) projects.set(project, (projects.get(project) || 0) + 1);
	}
	for (const [project, count] of projects) filters.push({ id: `docker:${project}`, label: project, kind: "docker", count });
	const types = new Map();
	for (const item of page.sites) if (item.type) types.set(item.type, (types.get(item.type) || 0) + 1);
	if (types.size > 1) {
		for (const [type, count] of types) filters.push({ id: `type:${type}`, label: typeLabel(type), kind: "type", count });
	}
	return filters;
}

// The sites and bookmarks a chip shows (sites first); everything for "all" or an unknown chip.
export function filterItems(page, id, { isUp = (item) => item.running } = {}) {
	const items = [...page.sites, ...page.bookmarks];
	const [kind, ...rest] = String(id || ALL).split(":");
	const value = rest.join(":");
	if (kind === "group") return items.filter((item) => item.group === value);
	if (kind === "running") return items.filter(isUp);
	if (kind === "docker") return page.bookmarks.filter((item) => item.docker?.project === value);
	if (kind === "type") return page.sites.filter((item) => item.type === value);
	return items;
}

export const UNGROUPED = "Bookmarks";

/*
 * [{ name, docker, items }]: your groups in the order each first appears, then bookmarks with
 * no group of their own by the Docker Compose project serving them (docker: true), then
 * the rest.
 */
export function groupItems(items) {
	const groups = new Map();
	for (const item of items || []) {
		const project = item.group ? "" : item.docker?.project || "";
		const id = item.group ? `g:${item.group}` : project ? `d:${project}` : "";
		if (!groups.has(id)) groups.set(id, { name: item.group || project, docker: Boolean(project), items: [] });
		groups.get(id).items.push(item);
	}
	const named = [...groups.entries()].filter(([id]) => id.startsWith("g:")).map(([, group]) => group);
	const docker = [...groups.entries()].filter(([id]) => id.startsWith("d:")).map(([, group]) => group);
	const rest = groups.get("");
	const list = [...named, ...docker];
	return rest ? [...list, { name: list.length ? "Other" : UNGROUPED, docker: false, items: rest.items }] : list;
}

export function groupNames(bookmarks) {
	return [...new Set((bookmarks || []).map((bookmark) => bookmark.group).filter(Boolean))];
}


// The keys after moving `key` one place earlier (-1) or later (1).
export function moveKey(keys, key, step) {
	const list = [...(keys || [])];
	const index = list.indexOf(key);
	const target = index + step;
	if (index < 0 || target < 0 || target >= list.length) return list;
	[list[index], list[target]] = [list[target], list[index]];
	return list;
}

// Every typed word is somewhere in the text (any order, any case).
export function matchesQuery(query, text) {
	const words = String(query || "")
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean);
	const haystack = String(text || "").toLowerCase();
	return words.every((word) => haystack.includes(word));
}

// Items (sites and bookmarks) by name, type, group and address.
export function searchItems(query, items) {
	return (items || []).filter((item) =>
		 matchesQuery(query, `${item.name} ${item.type || ""} ${item.group || ""} ${item.address} ${item.docker?.project || ""} ${item.docker?.container || ""}`),
	);
}

// Docker suggestions by name, container, image and address.
export function searchSuggestions(query, suggestions) {
	return (suggestions || []).filter((item) =>
		matchesQuery(query, `${item.name} ${item.container} ${item.project || ""} ${item.image || ""} ${shortUrl(item.url)}`),
	);
}

/*
 * What Enter in the search box does: open the first item that can be opened
 * ({ open: item }), or, when the only match is one stopped site, start it
 * ({ start: domain }). null when there is nothing to do.
 */
export function launcherEnter(items) {
	const list = items || [];
	const first = list.find((item) => item.openable);
	if (first) return { open: first };
	if (list.length === 1 && list[0].kind === "site") return { start: list[0].name };
	return null;
}

// Palette commands: one "Open …" per bookmark. Favorite ones show with nothing typed.
export function bookmarkCommands(bookmarks, favorites = []) {
	return (bookmarks || []).map((bookmark) => ({
		id: bookmarkKey(bookmark.id),
		title: bookmark.name,
		hint: shortUrl(bookmark.url),
		url: bookmark.url,
		bookmarkId: bookmark.id,
		keywords: `open bookmark bookmark ${bookmark.group || ""} ${shortUrl(bookmark.url)}`,
		group: "Bookmarks",
		favorite: favorites.includes(bookmarkKey(bookmark.id)),
	}));
}

// Counts one open. sendBeacon still goes out while the browser switches to the new tab.
export function markOpened(id) {
	if (!id || typeof navigator === "undefined") return;
	const body = JSON.stringify({ id });
	try {
		if (navigator.sendBeacon?.("/api/bookmarks/opened", new Blob([body], { type: "text/plain" }))) return;
	} catch {
		// fall through to fetch
	}
	fetch("/api/bookmarks/opened", { method: "POST", body, keepalive: true }).catch(() => {});
}

// Two letters for a bookmark's tile: "WF dev" -> "WF", "Pgadmin dev" -> "PD", "Jellyfin" -> "JE".
export function bookmarkInitials(name) {
	const words = String(name || "")
		.replace(/[^\p{L}\p{N}\s]/gu, " ")
		.split(/\s+/)
		.filter(Boolean);
	if (!words.length) return "?";
	if (/^\p{Lu}{2,}$/u.test(words[0])) return words[0].slice(0, 2);
	if (words.length > 1) return `${words[0][0]}${words[1][0]}`.toUpperCase();
	return words[0].slice(0, 2).toUpperCase();
}

// A steady number for a name, so each bookmark keeps the same tile color.
export function nameHash(name) {
	let hash = 0;
	for (const char of String(name || "")) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
	return hash;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]"]);

// Where a bookmark's own icon comes from: the server asks pages on this machine only, so
// other addresses get "" (and keep their letters).
export function iconSrc(url) {
	try {
		const parsed = new URL(url);
		if (!LOCAL_HOSTS.has(parsed.hostname)) return "";
		return `/api/bookmarks/icon?url=${encodeURIComponent(parsed.toString())}`;
	} catch {
		return "";
	}
}
