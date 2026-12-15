// Bookmarks: the pages you open often, kept in data/bookmarks.json
// and shared with the terminal
// (sh/menus/env_helpers_bookmarks.sh reads the same file):
//   {
//     "bookmarks": [{ id, name, url, group, container }],
//     "favorites": ["site:<domain>", "bookmark:<id>"],   starred, in the order shown
//     "opens":     { "<id>" | "site:<domain>": { count, at } },   how often each was opened
//     "dismissed": ["<container>:<port>"]       Docker suggestions you hid
//     "groups":    ["Work", "Trade"],             your groups, in the order shown
//     "siteGroups": { "<domain>": "Work" }        the group of each grouped site
//   }
// A bookmark's group is its own "group". Groups are dynamic: one exists while a site or a
// bookmark is in it; typing a new name makes it, and the last one out takes it away.
// A site's own bookmarks are not stored: they come from the site list. Sites can be
// favorites too, and their opens make the "most used" list.
// Files from before favorites had "pinned": true on a bookmark; those become favorites.
//
// Docker suggestions are running containers that publish a port on this machine and
// are not part of a site or of docker-env itself: Directus on 8055, Jellyfin on 8096 …
import fs from "fs";
import net from "net";
import path from "path";
import { randomBytes } from "crypto";
import { dataDir } from "./paths.js";

export const NAME_MAX = 60;
export const GROUP_MAX = 40;
export const URL_MAX = 2000;
export const BOOKMARKS_MAX = 200;
const OPENS_MAX = 500;
const DISMISSED_MAX = 200;
const FAVORITES_MAX = 100;

const SYSTEM_CONTAINERS = new Set(["nginx-proxy", "nginx-dozzle", "nginx-webui", "nginx-mkcert"]);
// Published ports that are not web pages: databases, mail, queues, caches.
const NOT_WEB_PORTS = new Set([
	22, 25, 53, 110, 143, 465, 587, 993, 995, 1025, 1433, 1521, 3306, 5432, 5672, 6379, 6380, 9042, 9092, 11211, 27017, 33060,
]);
// Images that serve no web page, whatever port they are published on (postgres on 3332).
const NOT_WEB_IMAGE =
	/(^|[/:])(postgres|postgis|mysql|mariadb|percona|redis|valkey|keydb|mongo|memcached|rabbitmq|kafka|zookeeper|cassandra|clickhouse-server|mssql-server)([:@-]|$)/i;
const LOOPBACK = new Set(["localhost", "127.0.0.1", "0.0.0.0", "[::1]", "::1"]);

export function bookmarksFile() {
	return process.env.BOOKMARKS_FILE || path.join(/*turbopackIgnore: true*/ dataDir(), "bookmarks.json");
}

function clip(value, max) {
	return String(value ?? "")
		.replace(/[\u0000-\u001f\u007f]/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, max);
}

// An http(s) address with a host, or "" when it is not one. "localhost:8096" gets http://.
export function cleanUrl(value) {
	let text = String(value ?? "").trim();
	if (!text || text.length > URL_MAX) return "";
	if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `http://${text}`;
	try {
		const url = new URL(text);
		if (url.protocol !== "http:" && url.protocol !== "https:") return "";
		if (!url.hostname || url.username || url.password) return "";
		return url.toString();
	} catch {
		return "";
	}
}

// The name a bookmark gets when none is typed: the host, with the port when there is one.
export function nameFromUrl(url) {
	try {
		const parsed = new URL(url);
		return clip(parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname, NAME_MAX);
	} catch {
		return "";
	}
}

function cleanId(value) {
	const id = String(value ?? "");
	return /^[a-z0-9][a-z0-9:._-]{0,120}$/i.test(id) ? id : "";
}

function cleanContainer(value) {
	const name = String(value ?? "");
	return /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(name) ? name : "";
}

function cleanBookmark(raw) {
	if (!raw || typeof raw !== "object") return null;
	const id = cleanId(raw.id);
	const url = cleanUrl(raw.url);
	if (!id || !url) return null;
	return {
		id,
		name: clip(raw.name, NAME_MAX) || nameFromUrl(url),
		url,
		group: clip(raw.group, GROUP_MAX),
		container: cleanContainer(raw.container),
	};
}

const BOOKMARK = "bookmark:";

// "site:<domain>" or "bookmark:<id>", or "" when it is neither.
export function cleanFavoriteKey(value) {
	const key = String(value ?? "");
	if (/^site:[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(key) && !key.includes("..")) return key;
	if (/^bookmark:[a-z0-9][a-z0-9._-]{0,120}$/i.test(key)) return key;
	return "";
}

const SITE_DOMAIN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;

function emptyState() {
	return { bookmarks: [], favorites: [], opens: {}, dismissed: [], groups: [], siteGroups: {} };
}

// The group name as typed, cleaned; an existing group spelled another way ("work" for
// "Work") is that group.
function groupName(value, groups = []) {
	const name = clip(value, GROUP_MAX);
	if (!name) return "";
	return groups.find((item) => item.toLowerCase() === name.toLowerCase()) || name;
}

// The groups list: saved order first, then groups in use that are not in it yet; groups
// nothing is in are dropped.
function liveGroups(saved, bookmarks, siteGroups) {
	const used = [...bookmarks.map((bookmark) => bookmark.group), ...Object.values(siteGroups)].filter(Boolean);
	const usedLower = new Set(used.map((name) => name.toLowerCase()));
	const list = [];
	for (const name of [...saved, ...used]) {
		if (usedLower.has(name.toLowerCase()) && !list.some((item) => item.toLowerCase() === name.toLowerCase())) list.push(name);
	}
	return list;
}

export function readBookmarksState() {
	let data;
	try {
		data = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ bookmarksFile(), "utf8"));
	} catch {
		return emptyState();
	}
	if (!data || typeof data !== "object" || Array.isArray(data)) return emptyState();
	const seen = new Set();
	const bookmarks = [];
	const pinned = [];
	for (const raw of Array.isArray(data.bookmarks) ? data.bookmarks : []) {
		const bookmark = cleanBookmark(raw);
		if (!bookmark || seen.has(bookmark.id)) continue;
		seen.add(bookmark.id);
		bookmarks.push(bookmark);
		if (raw.pinned === true) pinned.push(`${BOOKMARK}${bookmark.id}`);
	}
	const favorites = [];
	for (const raw of Array.isArray(data.favorites) ? data.favorites : pinned) {
		const key = cleanFavoriteKey(raw);
		if (!key || favorites.includes(key)) continue;
		if (key.startsWith(BOOKMARK) && !seen.has(key.slice(BOOKMARK.length))) continue;
		favorites.push(key);
	}
	const opens = {};
	if (data.opens && typeof data.opens === "object") {
		for (const [id, value] of Object.entries(data.opens)) {
			const count = Math.floor(Number(value?.count));
			if (!cleanId(id) || !Number.isFinite(count) || count < 1) continue;
			opens[id] = { count, at: Number.isFinite(Date.parse(value?.at)) ? String(value.at) : "" };
		}
	}
	const dismissed = (Array.isArray(data.dismissed) ? data.dismissed : [])
		.map(String)
		.filter((key) => /^[a-zA-Z0-9_.-]+:\d{1,5}$/.test(key))
		.slice(0, DISMISSED_MAX);
	const savedGroups = (Array.isArray(data.groups) ? data.groups : []).map((name) => clip(name, GROUP_MAX)).filter(Boolean);
	const siteGroups = {};
	if (data.siteGroups && typeof data.siteGroups === "object" && !Array.isArray(data.siteGroups)) {
		for (const [domain, name] of Object.entries(data.siteGroups)) {
			const group = clip(name, GROUP_MAX);
			if (SITE_DOMAIN.test(domain) && !domain.includes("..") && group) siteGroups[domain] = group;
		}
	}
	const kept = bookmarks.slice(0, BOOKMARKS_MAX);
	// One spelling per group: "work" on one bookmark and "Work" on another are one group.
	const groups = liveGroups(savedGroups, kept, siteGroups);
	for (const bookmark of kept) if (bookmark.group) bookmark.group = groupName(bookmark.group, groups);
	for (const domain of Object.keys(siteGroups)) siteGroups[domain] = groupName(siteGroups[domain], groups);
	return { bookmarks: kept, favorites: favorites.slice(0, FAVORITES_MAX), opens, dismissed, groups, siteGroups };
}

function writeState(state) {
	state.groups = liveGroups(state.groups || [], state.bookmarks, state.siteGroups || {});
	const file = bookmarksFile();
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const tmp = `${file}.tmp.${process.pid}`;
	fs.writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`);
	fs.renameSync(tmp, file);
	return state;
}

function fail(status, error) {
	return { status, body: { ok: false, error } };
}

function newId(name, taken) {
	const base =
		String(name || "bookmark")
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "")
			.slice(0, 40) || "bookmark";
	if (!taken.has(base) && !base.startsWith("site")) return base;
	for (;;) {
		const id = `${base}-${randomBytes(2).toString("hex")}`;
		if (!taken.has(id)) return id;
	}
}

// { name, url, group, favorite, container }: a new bookmark at the end of the list.
export function addBookmark(input = {}) {
	const url = cleanUrl(input.url);
	if (!url) return fail(400, "Enter an http:// or https:// address.");
	const state = readBookmarksState();
	if (state.bookmarks.length >= BOOKMARKS_MAX) return fail(409, `You have ${BOOKMARKS_MAX} bookmarks already. Remove some first.`);
	const name = clip(input.name, NAME_MAX) || nameFromUrl(url);
	const bookmark = {
		id: newId(name, new Set(state.bookmarks.map((item) => item.id))),
		name,
		url,
		group: groupName(input.group, state.groups),
		container: cleanContainer(input.container),
	};
	state.bookmarks.push(bookmark);
	if (input.favorite === true && state.favorites.length < FAVORITES_MAX) state.favorites.push(`${BOOKMARK}${bookmark.id}`);
	writeState(state);
	return { status: 200, body: { ok: true, bookmark } };
}

// Changes name, url, group or favorite of one bookmark; other fields are left as they are.
export function updateBookmark(id, patch = {}) {
	const state = readBookmarksState();
	const bookmark = state.bookmarks.find((item) => item.id === id);
	if (!bookmark) return fail(404, "That bookmark is gone. Refresh the page.");
	if ("url" in patch) {
		const url = cleanUrl(patch.url);
		if (!url) return fail(400, "Enter an http:// or https:// address.");
		bookmark.url = url;
	}
	if ("name" in patch) bookmark.name = clip(patch.name, NAME_MAX) || nameFromUrl(bookmark.url);
	if ("group" in patch) bookmark.group = groupName(patch.group, state.groups);
	if ("favorite" in patch) setFavoriteIn(state, `${BOOKMARK}${bookmark.id}`, patch.favorite === true);
	writeState(state);
	return { status: 200, body: { ok: true, bookmark } };
}

export function removeBookmark(id) {
	const state = readBookmarksState();
	const index = state.bookmarks.findIndex((item) => item.id === id);
	if (index < 0) return fail(404, "That bookmark is gone. Refresh the page.");
	state.bookmarks.splice(index, 1);
	delete state.opens[id];
	state.favorites = state.favorites.filter((key) => key !== `${BOOKMARK}${id}`);
	writeState(state);
	return { status: 200, body: { ok: true } };
}

function setFavoriteIn(state, key, on) {
	const has = state.favorites.includes(key);
	if (on && !has && state.favorites.length < FAVORITES_MAX) state.favorites.push(key);
	if (!on && has) state.favorites = state.favorites.filter((item) => item !== key);
}

// Stars or unstars a site ("site:<domain>") or a bookmark ("bookmark:<id>"). A new star goes last.
export function setFavorite(value, on) {
	const key = cleanFavoriteKey(value);
	if (!key) return fail(400, "Unknown site or bookmark");
	const state = readBookmarksState();
	if (key.startsWith(BOOKMARK) && !state.bookmarks.some((item) => item.id === key.slice(BOOKMARK.length))) return fail(404, "That bookmark is gone. Refresh the page.");
	if (on && !state.favorites.includes(key) && state.favorites.length >= FAVORITES_MAX) {
		return fail(409, `You have ${FAVORITES_MAX} favorites already.`);
	}
	setFavoriteIn(state, key, on === true);
	writeState(state);
	return { status: 200, body: { ok: true, favorites: state.favorites } };
}

// New order of the favorites. Keys not named keep their place after the named ones.
export function orderFavorites(keys) {
	if (!Array.isArray(keys)) return fail(400, "keys must be a list");
	const state = readBookmarksState();
	const first = [];
	for (const key of keys) {
		const clean = cleanFavoriteKey(key);
		if (clean && state.favorites.includes(clean) && !first.includes(clean)) first.push(clean);
	}
	state.favorites = [...first, ...state.favorites.filter((key) => !first.includes(key))];
	writeState(state);
	return { status: 200, body: { ok: true, favorites: state.favorites } };
}

// ---------------------------------------------------------------------------
// Groups
// ---------------------------------------------------------------------------

/*
 * Puts a site ("site:<domain>") or a bookmark ("bookmark:<id>") in a group; "" takes it out.
 * A name no group has yet makes a new group, last in the list.
 */
export function setItemGroup(value, group) {
	const key = cleanFavoriteKey(value);
	if (!key) return fail(400, "Unknown site or bookmark");
	const state = readBookmarksState();
	const name = groupName(group, state.groups);
	if (key.startsWith(BOOKMARK)) {
		const bookmark = state.bookmarks.find((item) => item.id === key.slice(BOOKMARK.length));
		if (!bookmark) return fail(404, "That bookmark is gone. Refresh the page.");
		bookmark.group = name;
	} else if (name) {
		state.siteGroups[key.slice(5)] = name;
	} else {
		delete state.siteGroups[key.slice(5)];
	}
	if (name && !state.groups.includes(name)) state.groups.push(name);
	writeState(state);
	return { status: 200, body: { ok: true, group: name, groups: state.groups } };
}

// Renames a group. To a name another group has: the two become one.
export function renameGroup(from, to) {
	const state = readBookmarksState();
	const old = state.groups.find((name) => name.toLowerCase() === String(from ?? "").toLowerCase());
	if (!old) return fail(404, "That group is gone. Refresh the page.");
	const others = state.groups.filter((name) => name !== old);
	const next = groupName(to, others);
	if (!next) return fail(400, "Type a name for the group.");
	for (const bookmark of state.bookmarks) if (bookmark.group === old) bookmark.group = next;
	for (const domain of Object.keys(state.siteGroups)) if (state.siteGroups[domain] === old) state.siteGroups[domain] = next;
	const merged = others.includes(next);
	state.groups = state.groups.map((name) => (name === old ? next : name)).filter((name, index, list) => list.indexOf(name) === index);
	writeState(state);
	return { status: 200, body: { ok: true, group: next, merged, groups: state.groups } };
}

// Takes everything out of a group; the sites and bookmarks themselves stay.
export function deleteGroup(value) {
	const state = readBookmarksState();
	const name = state.groups.find((item) => item.toLowerCase() === String(value ?? "").toLowerCase());
	if (!name) return fail(404, "That group is gone. Refresh the page.");
	for (const bookmark of state.bookmarks) if (bookmark.group === name) bookmark.group = "";
	for (const domain of Object.keys(state.siteGroups)) if (state.siteGroups[domain] === name) delete state.siteGroups[domain];
	writeState(state);
	return { status: 200, body: { ok: true, groups: state.groups } };
}

// New order of the groups. Groups not named keep their place after the named ones.
export function orderGroups(names) {
	if (!Array.isArray(names)) return fail(400, "names must be a list");
	const state = readBookmarksState();
	const first = names.map(String).filter((name, index, list) => state.groups.includes(name) && list.indexOf(name) === index);
	state.groups = [...first, ...state.groups.filter((name) => !first.includes(name))];
	writeState(state);
	return { status: 200, body: { ok: true, groups: state.groups } };
}

// One more open of a bookmark ("<id>") or of a site ("site:<domain>").
export function recordOpen(id, now = new Date()) {
	const key = cleanId(id);
	if (!key) return fail(400, "Unknown bookmark");
	const state = readBookmarksState();
	if (!key.startsWith("site:") && !state.bookmarks.some((item) => item.id === key)) return fail(404, "Unknown bookmark");
	const current = state.opens[key]?.count || 0;
	state.opens[key] = { count: current + 1, at: now.toISOString() };
	const entries = Object.entries(state.opens);
	if (entries.length > OPENS_MAX) {
		entries.sort((a, b) => String(b[1].at).localeCompare(String(a[1].at)));
		state.opens = Object.fromEntries(entries.slice(0, OPENS_MAX));
	}
	writeState(state);
	return { status: 200, body: { ok: true } };
}

// Hides a Docker suggestion ("<container>:<port>") until it is asked for again.
export function dismissSuggestion(key) {
	const value = String(key ?? "");
	if (!/^[a-zA-Z0-9_.-]+:\d{1,5}$/.test(value)) return fail(400, "Unknown suggestion");
	const state = readBookmarksState();
	if (!state.dismissed.includes(value)) state.dismissed = [value, ...state.dismissed].slice(0, DISMISSED_MAX);
	writeState(state);
	return { status: 200, body: { ok: true } };
}

export function restoreSuggestions() {
	const state = readBookmarksState();
	state.dismissed = [];
	writeState(state);
	return { status: 200, body: { ok: true } };
}

function containerName(row) {
	return String(row?.Names || row?.Name || "")
		.split(",")[0]
		.replace(/^\//, "")
		.trim();
}

// Host TCP ports a `docker ps` row publishes on this machine, each once:
// "0.0.0.0:8096->8096/tcp, :::8096->8096/tcp, 127.0.0.1:7007->8080/tcp" -> [8096, 7007].
export function publishedPorts(text) {
	const ports = [];
	for (const part of String(text || "").split(",")) {
		const match = part.trim().match(/^(?:\[?[0-9a-f.:]*\]?):(\d{1,5})(?:-(\d{1,5}))?->\d+(?:-\d+)?\/tcp$/i);
		if (!match) continue;
		const port = Number(match[1]);
		// A range of ports is not one page; only its first is offered.
		if (port > 0 && port < 65536 && !ports.includes(port)) ports.push(port);
	}
	return ports;
}

function localPort(url) {
	try {
		const parsed = new URL(url);
		if (!LOOPBACK.has(parsed.hostname)) return 0;
		return Number(parsed.port) || (parsed.protocol === "https:" ? 443 : 80);
	} catch {
		return 0;
	}
}

// Apps docker-env has a logo for, known by a word in a container's image or name:
// "directus/directus:11", "wf_dev-directus-dev", "elasticsearch:9" …
const APP_WORDS = [
	["directus", "directus"],
	["elasticsearch", "elasticsearch"],
	["elastic", "elasticsearch"],
	["wordpress", "wordpress"],
	["laravel", "laravel"],
	["php", "php"],
];

// The app type ("directus") a container's image or name says it runs, or "".
export function appTypeFor(image, name = "") {
	for (const text of [image, name]) {
		const words = String(text || "")
			.toLowerCase()
			.split(/[^a-z0-9]+/);
		for (const [word, type] of APP_WORDS) if (words.includes(word)) return type;
	}
	return "";
}

// The Compose project a `docker ps` row belongs to ("wf_dev"), from its labels, or "".
export function composeProject(row) {
	const labels = row?.Labels;
	if (labels && typeof labels === "object") return String(labels["com.docker.compose.project"] || "");
	const match = String(labels || "").match(/(?:^|,)com\.docker\.compose\.project=([^,]*)/);
	return match ? match[1].trim() : "";
}

/*
 * { "<bookmark id>": { container, project, app } } for bookmarks on this machine whose port a
 * running container publishes: which container (and Compose project) serves the page,
 * and the known app it runs ("directus", for its logo) or "".
 */
export function bookmarkContainers(bookmarks, psRows = []) {
	const byPort = new Map();
	for (const row of psRows || []) {
		if (String(row.State || "").toLowerCase() !== "running") continue;
		const name = containerName(row);
		const info = { container: name, project: composeProject(row), app: appTypeFor(row.Image, name) };
		for (const port of publishedPorts(row.Ports)) if (!byPort.has(port)) byPort.set(port, info);
	}
	const result = {};
	for (const bookmark of bookmarks || []) {
		const info = byPort.get(localPort(bookmark.url));
		if (info) result[bookmark.id] = info;
	}
	return result;
}

// "jellyfin" -> "Jellyfin", "my_app-web-1" -> "My app web".
export function titleFromContainer(name) {
	const words = String(name || "")
		.replace(/[-_.]\d+$/, "")
		.split(/[-_.]+/)
		.filter(Boolean);
	const text = words.join(" ");
	return clip(text.charAt(0).toUpperCase() + text.slice(1), NAME_MAX) || "Container";
}

/*
 * Running containers that publish a web port and have no bookmark yet.
 *   psRows   `docker ps --format '{{json .}}'` rows
 *   domains  the managed sites, whose containers are <domain> or <domain>-…
 */
export function dockerSuggestions(psRows, state, domains = []) {
	const linked = new Set(state.bookmarks.map((bookmark) => localPort(bookmark.url)).filter(Boolean));
	const dismissed = new Set(state.dismissed);
	const list = [];
	for (const row of psRows || []) {
		const name = containerName(row);
		if (!name || SYSTEM_CONTAINERS.has(name)) continue;
		if (String(row.State || "").toLowerCase() !== "running") continue;
		if (NOT_WEB_IMAGE.test(String(row.Image || ""))) continue;
		if (domains.some((domain) => domain && (name === domain || name.startsWith(`${domain}-`)))) continue;
		for (const port of publishedPorts(row.Ports)) {
			if (NOT_WEB_PORTS.has(port) || linked.has(port)) continue;
			const key = `${name}:${port}`;
			if (dismissed.has(key)) continue;
			list.push({
				key,
				container: name,
				image: String(row.Image || ""),
				app: appTypeFor(row.Image, name),
				project: composeProject(row),
				port,
				name: titleFromContainer(name),
				url: `http://localhost:${port}/`,
			});
		}
	}
	return list.sort((a, b) => a.name.localeCompare(b.name) || a.port - b.port);
}

// Inside the Web UI container, "localhost" is the container itself: the machine's own
// ports are reached through host.docker.internal.
function insideContainer() {
	try {
		return fs.existsSync("/.dockerenv");
	} catch {
		return false;
	}
}

function tcpOpen(host, port, timeoutMs) {
	return new Promise((resolve) => {
		const socket = net.connect({ host, port });
		const done = (value) => {
			socket.destroy();
			resolve(value);
		};
		socket.setTimeout(timeoutMs, () => done("down"));
		socket.once("connect", () => done("up"));
		socket.once("error", (error) => done(error?.code === "ENOTFOUND" || error?.code === "EAI_AGAIN" ? "unknown" : "down"));
	});
}

/*
 * { "<id>": "up" | "down" | "unknown" } for bookmarks on this machine (localhost and the
 * like). Other addresses are not checked: the Web UI does not call out to the internet.
 * A port a running container publishes counts as up without a check.
 */
export async function bookmarkStatuses(bookmarks, psRows = [], { timeoutMs = 800, inContainer = insideContainer() } = {}) {
	const published = new Set();
	for (const row of psRows || []) {
		if (String(row.State || "").toLowerCase() === "running") for (const port of publishedPorts(row.Ports)) published.add(port);
	}
	const host = inContainer ? "host.docker.internal" : "127.0.0.1";
	const result = {};
	await Promise.all(
		(bookmarks || []).map(async (bookmark) => {
			const port = localPort(bookmark.url);
			if (!port) return;
			result[bookmark.id] = published.has(port) ? "up" : await tcpOpen(host, port, timeoutMs);
		}),
	);
	return result;
}

// ---------------------------------------------------------------------------
// Bookmark icons: a bookmark on this machine shows its page's own icon (favicon). Only loopback
// addresses are asked, as for the status dots; a redirect to another host is not
// followed. What comes back must really be an image (checked by its first bytes).
// ---------------------------------------------------------------------------

export const ICON_MAX_BYTES = 256 * 1024;
const PAGE_MAX_BYTES = 512 * 1024;
const ICON_TTL_MS = 60 * 60 * 1000;
const ICON_MISS_TTL_MS = 10 * 60 * 1000;
const ICON_CACHE_MAX = 200;
const iconCache = new Map();

function isLoopbackUrl(value) {
	try {
		const url = new URL(value);
		return (url.protocol === "http:" || url.protocol === "https:") && LOOPBACK.has(url.hostname);
	} catch {
		return false;
	}
}

// The address to really ask: the same, or through host.docker.internal from the container.
function reachable(value, inContainer) {
	const url = new URL(value);
	if (inContainer) url.hostname = "host.docker.internal";
	else if (url.hostname === "0.0.0.0") url.hostname = "127.0.0.1";
	return url.toString();
}

// GET a loopback address, following at most 3 redirects that stay on this machine.
async function getLocal(value, { maxBytes, timeoutMs, inContainer, fetchImpl }) {
	let current = value;
	for (let hop = 0; hop < 4; hop += 1) {
		if (!isLoopbackUrl(current)) return null;
		let response;
		try {
			response = await fetchImpl(reachable(current, inContainer), {
				redirect: "manual",
				signal: AbortSignal.timeout(timeoutMs),
				headers: { "user-agent": "docker-env-webui" },
			});
		} catch {
			return null;
		}
		const location = response.headers.get("location");
		if (response.status >= 300 && response.status < 400 && location) {
			current = new URL(location, current).toString();
			continue;
		}
		if (!response.ok) return null;
		const length = Number(response.headers.get("content-length") || 0);
		if (length > maxBytes) return null;
		const body = Buffer.from(await response.arrayBuffer());
		if (body.length > maxBytes) return null;
		return { body, url: current };
	}
	return null;
}

// The image type of these bytes, or "" when they are not an image a tile can show.
export function sniffImage(body) {
	const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body || []);
	if (bytes.length < 4) return "";
	if (bytes[0] === 0x89 && bytes.toString("latin1", 1, 4) === "PNG") return "image/png";
	if (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 0) return "image/x-icon";
	if (bytes.toString("latin1", 0, 4) === "GIF8") return "image/gif";
	if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
	if (bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") return "image/webp";
	const head = bytes.toString("utf8", 0, Math.min(bytes.length, 1024)).replace(/^﻿/, "").trimStart();
	if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return "image/svg+xml";
	return "";
}

/*
 * The page's icon addresses, best first, from its <link rel="… icon …" href="…">
 * tags: SVG, then the largest size given, then the order on the page.
 */
export function iconHrefsFromHtml(html, base) {
	const found = [];
	const tags = String(html || "").match(/<link\b[^>]*>/gi) || [];
	tags.forEach((tag, index) => {
		const attr = (name) => tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
		const rel = attr("rel");
		const href = attr("href");
		if (!rel || !href) return;
		const relValue = (rel[2] ?? rel[3] ?? rel[4] ?? "").toLowerCase();
		if (!/(^|\s)(icon|apple-touch-icon)(\s|$)/.test(relValue)) return;
		let url;
		try {
			url = new URL((href[2] ?? href[3] ?? href[4] ?? "").trim(), base).toString();
		} catch {
			return;
		}
		const type = (attr("type")?.[2] || "").toLowerCase();
		const sizes = attr("sizes");
		const size = Math.max(0, ...String(sizes?.[2] ?? sizes?.[3] ?? sizes?.[4] ?? "").split(/\s+/).map((item) => Number(item.split("x")[0]) || 0));
		const svg = type.includes("svg") || /\.svg(\?|$)/i.test(url);
		found.push({ url, score: (svg ? 10000 : 0) + size, index });
	});
	return found.sort((a, b) => b.score - a.score || a.index - b.index).map((item) => item.url);
}

/*
 * { type, body } of the icon for a bookmark on this machine, or null: the page's icon bookmark,
 * then favicon.ico next to the page (after redirects), then /favicon.ico. Kept for an hour; a miss is asked again after 10 minutes.
 */
export async function bookmarkIcon(value, { inContainer = insideContainer(), fetchImpl = fetch, now = Date.now(), timeoutMs = 1500 } = {}) {
	if (!isLoopbackUrl(value)) return null;
	const pageUrl = new URL(value).toString();
	const hit = iconCache.get(pageUrl);
	if (hit && now - hit.at < (hit.icon ? ICON_TTL_MS : ICON_MISS_TTL_MS)) return hit.icon;

	const options = { inContainer, fetchImpl, timeoutMs };
	const candidates = [];
	const page = await getLocal(pageUrl, { ...options, maxBytes: PAGE_MAX_BYTES });
	const finalUrl = page?.url || pageUrl;
	if (page) candidates.push(...iconHrefsFromHtml(page.body.toString("utf8"), finalUrl));
	// Apps that set their icon from script (Directus) keep favicon.ico next to the page
	// a redirect lands on (/admin/favicon.ico); most others at the root.
	const folder = new URL(finalUrl);
	if (!folder.pathname.endsWith("/")) folder.pathname += "/";
	candidates.push(new URL("favicon.ico", folder).toString(), new URL("/favicon.ico", finalUrl).toString());

	let icon = null;
	for (const candidate of [...new Set(candidates)].slice(0, 5)) {
		const got = await getLocal(candidate, { ...options, maxBytes: ICON_MAX_BYTES });
		const type = got ? sniffImage(got.body) : "";
		if (type) {
			icon = { type, body: got.body };
			break;
		}
	}
	if (iconCache.size >= ICON_CACHE_MAX) iconCache.delete(iconCache.keys().next().value);
	iconCache.set(pageUrl, { at: now, icon });
	return icon;
}

export function clearIconCache() {
	iconCache.clear();
}
