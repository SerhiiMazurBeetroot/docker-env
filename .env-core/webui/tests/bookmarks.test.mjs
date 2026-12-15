import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
	addBookmark,
	appTypeFor,
	cleanUrl,
	clearIconCache,
	deleteGroup,
	orderGroups,
	renameGroup,
	setItemGroup,
	iconHrefsFromHtml,
	composeProject,
	bookmarkContainers,
	bookmarkIcon,
	sniffImage,
	dismissSuggestion,
	dockerSuggestions,
	bookmarkStatuses,
	publishedPorts,
	readBookmarksState,
	recordOpen,
	removeBookmark,
	orderFavorites,
	restoreSuggestions,
	setFavorite,
	titleFromContainer,
	updateBookmark,
} from "../lib/bookmarks.js";
import {
	ALL,
	buildFilters,
	buildLauncher,
	filterItems,
	groupItems,
	iconSrc,
	launcherEnter,
	bookmarkCommands,
	bookmarkInitials,
	matchesQuery,
	moveKey,
	nameHash,
	rankSites,
	searchItems,
	searchSuggestions,
	shortUrl,
	siteExtraUrls,
} from "../app/lib/bookmarks.js";
import { buildCommands, matchCommands } from "../app/lib/commands.js";

function useFile(t) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docker-env-bookmarks-"));
	process.env.BOOKMARKS_FILE = path.join(dir, "bookmarks.json");
	t.after(() => {
		delete process.env.BOOKMARKS_FILE;
		fs.rmSync(dir, { recursive: true, force: true });
	});
	return process.env.BOOKMARKS_FILE;
}

test("addresses: http(s) only, a scheme added when typed without one", () => {
	assert.equal(cleanUrl("localhost:8096"), "http://localhost:8096/");
	assert.equal(cleanUrl(" https://staging.example.com/app "), "https://staging.example.com/app");
	assert.equal(cleanUrl("javascript:alert(1)"), "");
	assert.equal(cleanUrl("file:///etc/passwd"), "");
	assert.equal(cleanUrl("ftp://host"), "");
	assert.equal(cleanUrl("http://user:pass@host"), "", "no credentials in a saved bookmark");
	assert.equal(cleanUrl(""), "");
});

test("add, change and remove bookmarks", (t) => {
	const file = useFile(t);
	assert.deepEqual(readBookmarksState(), { bookmarks: [], favorites: [], opens: {}, dismissed: [], groups: [], siteGroups: {} });

	const jelly = addBookmark({ url: "localhost:8096", name: "Jellyfin", group: "Media", favorite: true, container: "jellyfin" });
	assert.equal(jelly.status, 200);
	assert.equal(jelly.body.bookmark.id, "jellyfin");
	assert.equal(jelly.body.bookmark.url, "http://localhost:8096/");

	const named = addBookmark({ url: "http://localhost:8055" });
	assert.equal(named.body.bookmark.name, "localhost:8055", "no name: the host and port");
	const again = addBookmark({ url: "http://other:1", name: "Jellyfin" });
	assert.match(again.body.bookmark.id, /^jellyfin-[0-9a-f]{4}$/, "ids stay unique");
	assert.match(addBookmark({ url: "http://x", name: "Site one" }).body.bookmark.id, /^site-one-/, "never looks like a site's id");
	assert.equal(addBookmark({ url: "nope://x" }).status, 400);

	assert.deepEqual(readBookmarksState().favorites, ["bookmark:jellyfin"], "added as a favorite");
	assert.equal(updateBookmark("jellyfin", { favorite: false, group: "  Media  ", name: "" }).body.bookmark.name, "localhost:8096");
	assert.deepEqual(readBookmarksState().favorites, []);
	assert.equal(readBookmarksState().bookmarks[0].group, "Media");
	updateBookmark("jellyfin", { favorite: true });
	assert.equal(updateBookmark("jellyfin", { url: "javascript:x" }).status, 400);
	assert.equal(updateBookmark("missing", {}).status, 404);

	recordOpen("jellyfin");
	assert.equal(removeBookmark("jellyfin").status, 200);
	assert.equal(readBookmarksState().opens.jellyfin, undefined, "its count goes with it");
	assert.deepEqual(readBookmarksState().favorites, [], "and its star");
	assert.equal(removeBookmark("jellyfin").status, 404);
	assert.ok(fs.readFileSync(file, "utf8").endsWith("\n"));
});

test("favorites: sites and bookmarks, starred, unstarred and ordered", (t) => {
	useFile(t);
	addBookmark({ url: "http://localhost:8055", name: "Directus" });
	assert.equal(setFavorite("site:blog", true).status, 200);
	assert.equal(setFavorite("bookmark:directus", true).status, 200);
	setFavorite("site:blog", true);
	assert.deepEqual(readBookmarksState().favorites, ["site:blog", "bookmark:directus"], "a new star goes last, never twice");
	assert.equal(setFavorite("bookmark:missing", true).status, 404);
	assert.equal(setFavorite("../x", true).status, 400);
	assert.equal(setFavorite("site:../x", true).status, 400);
	orderFavorites(["bookmark:directus", "site:unknown"]);
	assert.deepEqual(readBookmarksState().favorites, ["bookmark:directus", "site:blog"], "named first, the rest keep their place");
	setFavorite("site:blog", false);
	assert.deepEqual(readBookmarksState().favorites, ["bookmark:directus"]);
});

test("a file from before favorites: pinned bookmarks become favorites", (t) => {
	const file = useFile(t);
	fs.writeFileSync(
		file,
		JSON.stringify({ bookmarks: [{ id: "wf", url: "http://localhost:8055", pinned: true }, { id: "pg", url: "http://localhost:8096" }] }),
	);
	assert.deepEqual(readBookmarksState().favorites, ["bookmark:wf"]);
	fs.writeFileSync(file, JSON.stringify({ bookmarks: [{ id: "wf", url: "http://localhost:8055", pinned: true }], favorites: ["bookmark:gone", "site:blog"] }));
	assert.deepEqual(readBookmarksState().favorites, ["site:blog"], "a saved list wins; stars of removed bookmarks drop out");
});

test("opens are counted for bookmarks and sites only", (t) => {
	useFile(t);
	addBookmark({ url: "http://localhost:8055", name: "Directus" });
	recordOpen("directus", new Date("2026-12-01T10:00:00Z"));
	recordOpen("directus", new Date("2026-12-02T10:00:00Z"));
	recordOpen("site:blog");
	const { opens } = readBookmarksState();
	assert.deepEqual(opens.directus, { count: 2, at: "2026-12-02T10:00:00.000Z" });
	assert.equal(opens["site:blog"].count, 1);
	assert.equal(recordOpen("nothing").status, 404);
	assert.equal(recordOpen("../x").status, 400);
});

test("a broken or hand-edited file is read safely", (t) => {
	const file = useFile(t);
	fs.writeFileSync(file, "{not json");
	assert.deepEqual(readBookmarksState().bookmarks, []);
	fs.writeFileSync(
		file,
		JSON.stringify({
			bookmarks: [
				{ id: "ok", url: "http://localhost:1", name: "A" },
				{ id: "ok", url: "http://localhost:2" },
				{ id: "bad url", url: "http://x" },
				{ id: "js", url: "javascript:alert(1)" },
				"text",
			],
			opens: { ok: { count: "3" }, gone: { count: -1 } },
			dismissed: ["web:80", "../x"],
		}),
	);
	const state = readBookmarksState();
	assert.deepEqual(
		state.bookmarks.map((bookmark) => bookmark.id),
		["ok"],
	);
	assert.equal(state.opens.ok.count, 3);
	assert.equal(state.opens.gone, undefined);
	assert.deepEqual(state.dismissed, ["web:80"]);
});

test("published ports from docker ps", () => {
	assert.deepEqual(publishedPorts("0.0.0.0:8096->8096/tcp, :::8096->8096/tcp, 127.0.0.1:7007->8080/tcp"), [8096, 7007]);
	assert.deepEqual(publishedPorts("[::]:8055->8055/tcp"), [8055]);
	assert.deepEqual(publishedPorts("8080/tcp, 0.0.0.0:53->53/udp"), [], "not published, or not tcp");
	assert.deepEqual(publishedPorts(""), []);
	assert.equal(titleFromContainer("jellyfin"), "Jellyfin");
	assert.equal(titleFromContainer("my_app-web-1"), "My app web");
});

test("Docker suggestions leave out sites, system, linked, hidden and non-web ports", () => {
	const rows = [
		{ Names: "jellyfin", State: "running", Image: "jellyfin/jellyfin", Ports: "0.0.0.0:8096->8096/tcp, :::8096->8096/tcp" },
		{ Names: "directus", State: "running", Image: "directus/directus", Ports: "0.0.0.0:8055->8055/tcp" },
		{ Names: "pg", State: "running", Image: "postgres", Ports: "0.0.0.0:5432->5432/tcp" },
		{ Names: "old", State: "exited", Image: "x", Ports: "" },
		{ Names: "nginx-dozzle", State: "running", Ports: "127.0.0.1:7007->8080/tcp" },
		{ Names: "blog-php", State: "running", Ports: "0.0.0.0:9001->80/tcp" },
		{ Names: "portainer", State: "running", Image: "portainer", Ports: "0.0.0.0:9000->9000/tcp" },
		{ Names: "app-postgres", State: "running", Image: "postgres:16-alpine", Ports: "127.0.0.1:3332->5432/tcp" },
		{ Names: "cache", State: "running", Image: "bitnami/redis", Ports: "0.0.0.0:7000->6379/tcp" },
	];
	const state = { bookmarks: [{ id: "d", url: "http://127.0.0.1:8055/" }], opens: {}, dismissed: ["portainer:9000"] };
	const list = dockerSuggestions(rows, state, ["blog"]);
	assert.deepEqual(
		list.map((item) => item.key),
		["jellyfin:8096"],
	);
	assert.equal(list[0].url, "http://localhost:8096/");
	assert.equal(list[0].name, "Jellyfin");
});

test("hiding a suggestion and bringing them back", (t) => {
	useFile(t);
	assert.equal(dismissSuggestion("jellyfin:8096").status, 200);
	assert.equal(dismissSuggestion("bad key").status, 400);
	assert.deepEqual(readBookmarksState().dismissed, ["jellyfin:8096"]);
	restoreSuggestions();
	assert.deepEqual(readBookmarksState().dismissed, []);
});

test("status: only bookmarks on this machine are checked", async (t) => {
	const server = net.createServer((socket) => socket.end());
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	t.after(() => server.close());
	const port = server.address().port;
	// A port nothing listens on: take one and free it again.
	const spare = net.createServer();
	await new Promise((resolve) => spare.listen(0, "127.0.0.1", resolve));
	const closed = spare.address().port;
	await new Promise((resolve) => spare.close(resolve));

	const status = await bookmarkStatuses(
		[
			{ id: "up", url: `http://localhost:${port}/` },
			{ id: "down", url: `http://127.0.0.1:${closed}/` },
			{ id: "docker", url: "http://localhost:8096/" },
			{ id: "far", url: "https://staging.example.com/" },
		],
		[{ State: "running", Ports: "0.0.0.0:8096->8096/tcp" }],
		{ inContainer: false, timeoutMs: 500 },
	);
	assert.deepEqual(status, { up: "up", down: "down", docker: "up" });
});

test("most used sites: opens first, then the latest use", () => {
	const projects = [
		{ domain: "a", url: "https://dev.a.local", lastUsed: { at: "2026-12-09T00:00:00Z" } },
		{ domain: "b", url: "https://dev.b.local", lastUsed: { at: "2026-11-01T00:00:00Z" } },
		{ domain: "c", url: "https://dev.c.local" },
		{ domain: "gone", url: "https://dev.gone.local", status: "archived" },
		{ domain: "nourl" },
	];
	const opens = { "site:c": { count: 4, at: "2026-12-01T00:00:00Z" }, "site:b": { count: 4, at: "2026-12-05T00:00:00Z" } };
	assert.deepEqual(
		rankSites(projects, opens).map((item) => item.domain),
		["b", "c", "a"],
	);
	assert.equal(rankSites(projects, opens)[0].opens, 4);
	assert.equal(rankSites(projects, opens, 1).length, 1);
});

const PROJECTS = [
	{ domain: "wp-test", type: "wordpress", url: "https://dev.wp-test.local", running: false, urls: [{ key: "DOMAIN_ADMIN", url: "https://dev.wp-test.local/wp-admin" }] },
	{ domain: "shop", type: "bedrock", url: "https://dev.shop.local", running: true },
];
const BOOKMARKS = [
	{ id: "pg", name: "Pgadmin", url: "http://localhost:8096/", group: "Tools" },
	{ id: "jelly", name: "Jellyfin", url: "http://localhost:8097/", group: "Media" },
	{ id: "docs", name: "Team docs", url: "https://docs.example.com/", group: "" },
];

test("the page: favorites in your order, most used without them, every site and bookmark", () => {
	const opens = {
		"site:shop": { count: 9, at: "2026-12-01T00:00:00Z" },
		pg: { count: 3, at: "2026-12-05T00:00:00Z" },
		jelly: { count: 3, at: "2026-12-06T00:00:00Z" },
	};
	const page = buildLauncher({ projects: PROJECTS, bookmarks: BOOKMARKS, opens, favorites: ["bookmark:docs", "site:shop", "site:gone"] });
	assert.deepEqual(page.favorites.map((item) => item.key), ["bookmark:docs", "site:shop"], "unknown keys are left out");
	assert.deepEqual(page.mostUsed.map((item) => item.key), ["bookmark:jelly", "bookmark:pg"], "favorites are not repeated; ties by last open");
	assert.deepEqual(page.sites.map((item) => item.name), ["shop", "wp-test"]);
	const shop = page.sites[0];
	assert.equal(shop.favorite, true);
	assert.equal(shop.openable, true);
	assert.equal(page.sites[1].openable, false, "a stopped site can not be opened");
	assert.deepEqual(page.sites[1].extras, [{ label: "Admin", url: "https://dev.wp-test.local/wp-admin" }]);
	assert.equal(page.bookmarks[0].opens, 3);
	assert.equal(page.bookmarks[0].openId, "pg");
	assert.equal(shop.openId, "site:shop");
});

test("groups, moving favorites, short addresses", () => {
	const items = [
		{ key: "a", group: "Media" },
		{ key: "b", group: "" },
		{ key: "c", group: "Media" },
		{ key: "d", group: "Tools" },
	];
	assert.deepEqual(
		groupItems(items).map((group) => [group.name, group.items.map((item) => item.key)]),
		[
			["Media", ["a", "c"]],
			["Tools", ["d"]],
			["Other", ["b"]],
		],
	);
	assert.equal(groupItems([{ key: "x", group: "" }])[0].name, "Bookmarks");
	assert.deepEqual(moveKey(["a", "b", "c"], "c", -1), ["a", "c", "b"]);
	assert.deepEqual(moveKey(["a", "b", "c"], "a", -1), ["a", "b", "c"], "already first");
	assert.deepEqual(moveKey(["a", "b"], "zz", 1), ["a", "b"]);
	assert.equal(shortUrl("http://localhost:8096/"), "localhost:8096");
	assert.equal(shortUrl("https://x.dev/app?y=1"), "x.dev/app?y=1");
	assert.deepEqual(
		siteExtraUrls({ urls: [{ key: "DOMAIN_FULL", url: "x" }, { key: "DOMAIN_ADMIN", url: "y" }, { key: "DOMAIN_DB", url: "z" }] }).map((item) => item.label),
		["Admin", "DB"],
	);
});

test("palette: bookmarks open in a new tab, favorite ones show with nothing typed", () => {
	assert.equal(bookmarkCommands(BOOKMARKS)[0].url, "http://localhost:8096/");
	const commands = buildCommands({ projects: [], features: { bookmarks: true }, bookmarks: BOOKMARKS, favorites: ["bookmark:jelly"] });
	const empty = matchCommands(commands, "").map((command) => command.id);
	assert.ok(empty.includes("bookmark:jelly"));
	assert.ok(!empty.includes("bookmark:docs"));
	assert.equal(matchCommands(commands, "team")[0].id, "bookmark:docs");
	assert.equal(matchCommands(commands, "media")[0].id, "bookmark:jelly", "found by group");
	assert.ok(commands.some((command) => command.id === "page:bookmarks"));
	const off = buildCommands({ projects: [], features: {}, bookmarks: BOOKMARKS, favorites: ["bookmark:jelly"] });
	assert.ok(!off.some((command) => command.id === "page:bookmarks" || command.url), "developer only: no page and no bookmarks");
});

test("search narrows sites, bookmarks and suggestions", () => {
	const page = buildLauncher({ projects: PROJECTS, bookmarks: BOOKMARKS });
	const all = [...page.sites, ...page.bookmarks];
	assert.ok(matchesQuery("TEST wp", "wp-test wordpress"), "any order, any case");
	assert.ok(!matchesQuery("wp shop", "wp-test"));
	assert.deepEqual(searchItems("tools", all).map((item) => item.key), ["bookmark:pg"], "by group");
	assert.deepEqual(searchItems("8096", all).map((item) => item.key), ["bookmark:pg"], "by port");
	assert.deepEqual(searchItems("wordpress", all).map((item) => item.key), ["site:wp-test"], "by type");
	const suggestions = [{ key: "es:9200", name: "Elasticsearch dev", container: "elasticsearch-dev", image: "elasticsearch:9", url: "http://localhost:9200/" }];
	assert.equal(searchSuggestions("elastic", suggestions).length, 1, "by container");
	assert.equal(searchSuggestions("jelly", suggestions).length, 0);
});

test("Enter opens the first item that can open, or starts the only stopped site", () => {
	const page = buildLauncher({ projects: PROJECTS, bookmarks: BOOKMARKS });
	const [shop, wp] = page.sites;
	assert.equal(launcherEnter([wp, shop, page.bookmarks[0]]).open.key, "site:shop", "a stopped site is skipped");
	assert.equal(launcherEnter([wp, page.bookmarks[0]]).open.key, "bookmark:pg");
	assert.deepEqual(launcherEnter([wp]), { start: "wp-test" });
	assert.equal(launcherEnter([wp, { ...wp, key: "site:b", name: "b" }]), null, "two stopped sites: nothing is guessed");
	assert.equal(launcherEnter([]), null);
});

test("bookmark tiles: two letters and a steady color", () => {
	assert.equal(bookmarkInitials("WF dev"), "WF");
	assert.equal(bookmarkInitials("Pgadmin dev"), "PD");
	assert.equal(bookmarkInitials("jellyfin"), "JE");
	assert.equal(bookmarkInitials("  "), "?");
	assert.equal(bookmarkInitials("Élan — docs"), "ÉD");
	assert.equal(nameHash("Jellyfin"), nameHash("Jellyfin"));
	assert.notEqual(nameHash("Jellyfin"), nameHash("Pgadmin"));
});

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const ICO = Buffer.from([0, 0, 1, 0, 1, 0, 16, 16]);

test("icons: only real images pass", () => {
	assert.equal(sniffImage(PNG), "image/png");
	assert.equal(sniffImage(ICO), "image/x-icon");
	assert.equal(sniffImage(Buffer.from('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"></svg>')), "image/svg+xml");
	assert.equal(sniffImage(Buffer.from("<!doctype html><html>")), "", "an HTML error page is not an icon");
	assert.equal(sniffImage(Buffer.from('{"error":"not found"}')), "");
	assert.equal(sniffImage(Buffer.alloc(0)), "");
});

test("icons: the page's icon bookmarks, best first", () => {
	const html = `<link rel="stylesheet" href="/a.css">
		<link rel="icon" href="/favicon-16.png" sizes="16x16">
		<link rel='shortcut icon' href='fav.ico'>
		<link href="/icon-192.png" rel="apple-touch-icon" sizes="192x192">
		<link rel="icon" type="image/svg+xml" href="/logo.svg">`;
	assert.deepEqual(iconHrefsFromHtml(html, "http://localhost:8055/admin/"), [
		"http://localhost:8055/logo.svg",
		"http://localhost:8055/icon-192.png",
		"http://localhost:8055/favicon-16.png",
		"http://localhost:8055/admin/fav.ico",
	]);
	assert.deepEqual(iconHrefsFromHtml("<p>no bookmarks</p>", "http://localhost/"), []);
});

function fakeFetch(routes, seen = []) {
	return async (url) => {
		seen.push(url);
		const route = routes[url];
		if (!route) return new Response("nope", { status: 404 });
		if (route.redirect) return new Response(null, { status: 302, headers: { location: route.redirect } });
		return new Response(route.body, { status: 200 });
	};
}

test("icons: follow a redirect on this machine, then favicon.ico next to the page", async () => {
	clearIconCache();
	const seen = [];
	const fetchImpl = fakeFetch(
		{
			"http://localhost:8055/": { redirect: "./admin" },
			"http://localhost:8055/admin": { body: "<html>no icon bookmark</html>" },
			"http://localhost:8055/admin/favicon.ico": { body: ICO },
		},
		seen,
	);
	const icon = await bookmarkIcon("http://localhost:8055/", { inContainer: false, fetchImpl, now: 1 });
	assert.equal(icon.type, "image/x-icon");
	assert.equal((await bookmarkIcon("http://localhost:8055/", { inContainer: false, fetchImpl, now: 2 })).type, "image/x-icon");
	assert.equal(seen.length, 3, "the second ask comes from the cache");
});

test("icons: never another host, never a page that is not an image", async () => {
	clearIconCache();
	const seen = [];
	const fetchImpl = fakeFetch(
		{
			"http://localhost:9000/": { redirect: "https://evil.example.com/" },
			"http://localhost:9000/favicon.ico": { redirect: "https://evil.example.com/x.ico" },
			"http://localhost:9100/": { body: '<link rel="icon" href="http://example.com/i.png">' },
			"http://localhost:9100/favicon.ico": { body: "<html>login</html>" },
		},
		seen,
	);
	assert.equal(await bookmarkIcon("https://docs.example.com/", { inContainer: false, fetchImpl, now: 1 }), null);
	assert.equal(await bookmarkIcon("http://localhost:9000/", { inContainer: false, fetchImpl, now: 1 }), null);
	assert.equal(await bookmarkIcon("http://localhost:9100/", { inContainer: false, fetchImpl, now: 1 }), null);
	assert.ok(seen.every((url) => new URL(url).hostname === "localhost"), seen.join(" "));
	const inside = [];
	await bookmarkIcon("http://localhost:9200/", { inContainer: true, fetchImpl: fakeFetch({}, inside), now: 1 });
	assert.ok(inside.every((url) => new URL(url).hostname === "host.docker.internal"));
	assert.equal(iconSrc("https://docs.example.com/"), "", "the page does not ask for remote icons");
	assert.equal(iconSrc("http://localhost:8096/"), "/api/bookmarks/icon?url=http%3A%2F%2Flocalhost%3A8096%2F");
});

test("a bookmark served by a known app in Docker gets its logo", () => {
	assert.equal(appTypeFor("directus/directus:11.7.2"), "directus");
	assert.equal(appTypeFor("docker.elastic.co/elasticsearch/elasticsearch:9"), "elasticsearch");
	assert.equal(appTypeFor("dpage/pgadmin4", "pgadmin"), "");
	assert.equal(appTypeFor("custom:1", "wf_dev-directus-dev"), "directus", "by the container name");
	const rows = [
		{
			Names: "wf_dev-directus-dev",
			Image: "directus/directus:11",
			State: "running",
			Ports: "0.0.0.0:8055->8055/tcp",
			Labels: "com.docker.compose.service=directus,com.docker.compose.project=wf_dev",
		},
		{ Names: "old-directus", Image: "directus/directus:10", State: "exited", Ports: "0.0.0.0:8056->8055/tcp" },
	];
	const bookmarks = [
		{ id: "wf", url: "http://localhost:8055/" },
		{ id: "old", url: "http://localhost:8056/" },
		{ id: "docs", url: "https://docs.example.com/" },
	];
	assert.deepEqual(bookmarkContainers(bookmarks, rows), { wf: { container: "wf_dev-directus-dev", project: "wf_dev", app: "directus" } });
	const [suggestion] = dockerSuggestions(rows, { bookmarks: [], dismissed: [] }, []);
	assert.equal(suggestion.app, "directus", "suggestions show the logo too");
	assert.equal(suggestion.project, "wf_dev");
	const page = buildLauncher({ bookmarks, containers: bookmarkContainers(bookmarks, rows) });
	assert.equal(page.bookmarks.find((item) => item.key === "bookmark:wf").app, "directus");
});

test("bookmarks show which Docker project serves them, and group by it", () => {
	assert.equal(composeProject({ Labels: "a=1,com.docker.compose.project=wf_dev,b=2" }), "wf_dev");
	assert.equal(composeProject({ Labels: { "com.docker.compose.project": "x" } }), "x");
	assert.equal(composeProject({ Labels: "" }), "");
	const bookmarks = [
		{ id: "es", name: "Elasticsearch dev", url: "http://localhost:9200/" },
		{ id: "media", name: "Jellyfin", url: "http://localhost:8097/", group: "Media" },
		{ id: "old", name: "Old", url: "http://localhost:9999/", container: "old-app" },
		{ id: "docs", name: "Docs", url: "https://docs.example.com/" },
		{ id: "pg", name: "Pgadmin", url: "http://localhost:8096/", group: "Tools" },
	];
	const containers = {
		es: { container: "elasticsearch-dev", project: "wf_dev", app: "elasticsearch" },
		pg: { container: "pgadmin-dev", project: "wf_dev", app: "" },
	};
	const page = buildLauncher({ bookmarks, containers });
	const byId = (id) => page.bookmarks.find((item) => item.openId === id);
	assert.deepEqual(byId("es").docker, { container: "elasticsearch-dev", project: "wf_dev", app: "elasticsearch", running: true });
	assert.deepEqual(byId("old").docker, { container: "old-app", project: "", app: "", running: false }, "added from Docker, not running now");
	assert.equal(byId("docs").docker, null);
	assert.deepEqual(
		groupItems(page.bookmarks).map((group) => [group.name, group.docker, group.items.map((item) => item.openId)]),
		[
			["Media", false, ["media"]],
			["Tools", false, ["pg"]],
			["wf_dev", true, ["es"]],
			["Other", false, ["old", "docs"]],
		],
		"your own group wins over the Docker project",
	);
	assert.deepEqual(searchItems("wf_dev", page.bookmarks).map((item) => item.openId), ["es", "pg"], "found by project");
	assert.deepEqual(searchItems("elasticsearch-dev", page.bookmarks).map((item) => item.openId), ["es"], "and by container");
});

test("groups: made by naming them, for sites and bookmarks, gone when empty", (t) => {
	useFile(t);
	addBookmark({ url: "http://localhost:8055", name: "Directus" });
	addBookmark({ url: "https://tradingview.com", name: "TradingView", group: "Trade" });
	assert.deepEqual(readBookmarksState().groups, ["Trade"]);
	assert.equal(setItemGroup("site:blog", "Work").status, 200);
	assert.equal(setItemGroup("bookmark:directus", "work").body.group, "Work", "another spelling is the same group");
	let state = readBookmarksState();
	assert.deepEqual(state.groups, ["Trade", "Work"]);
	assert.deepEqual(state.siteGroups, { blog: "Work" });
	assert.equal(state.bookmarks.find((bookmark) => bookmark.id === "directus").group, "Work");
	assert.equal(setItemGroup("bookmark:missing", "Work").status, 404);
	assert.equal(setItemGroup("site:../x", "Work").status, 400);

	orderGroups(["Work"]);
	assert.deepEqual(readBookmarksState().groups, ["Work", "Trade"]);

	assert.equal(renameGroup("Work", "Job").status, 200);
	state = readBookmarksState();
	assert.deepEqual(state.groups, ["Job", "Trade"], "keeps its place");
	assert.deepEqual(state.siteGroups, { blog: "Job" });
	assert.equal(renameGroup("Job", "trade").body.merged, true, "to an existing name: one group");
	state = readBookmarksState();
	assert.deepEqual(state.groups, ["Trade"]);
	assert.equal(state.bookmarks.find((bookmark) => bookmark.id === "directus").group, "Trade");
	assert.equal(renameGroup("Trade", "  ").status, 400);

	assert.equal(deleteGroup("Trade").status, 200);
	state = readBookmarksState();
	assert.deepEqual(state.groups, []);
	assert.deepEqual(state.siteGroups, {});
	assert.equal(state.bookmarks.length, 2, "the bookmarks stay");

	setItemGroup("site:blog", "Funny");
	setItemGroup("site:blog", "");
	assert.deepEqual(readBookmarksState().groups, [], "the last one out takes the group away");
	assert.equal(deleteGroup("Nope").status, 404);
});

test("the page: your groups as sections, chips for groups, running, Docker projects and types", () => {
	const projects = [
		{ domain: "blog", type: "wordpress", url: "https://dev.blog.local", running: true },
		{ domain: "shop", type: "nextjs", url: "https://dev.shop.local", running: false },
	];
	const bookmarks = [
		{ id: "tv", name: "TradingView", url: "https://tradingview.com/", group: "Trade" },
		{ id: "es", name: "Elasticsearch", url: "http://localhost:9200/" },
		{ id: "memes", name: "Memes", url: "https://memes.example.com/", group: "Funny" },
	];
	const containers = { es: { container: "elasticsearch-dev", project: "wf_dev", app: "elasticsearch" } };
	const page = buildLauncher({ projects, bookmarks, containers, groups: ["Funny", "Work"], siteGroups: { blog: "Trade" } });
	assert.deepEqual(
		page.groups.map((group) => [group.name, group.items.map((item) => item.key)]),
		[
			["Funny", ["bookmark:memes"]],
			["Trade", ["site:blog", "bookmark:tv"]],
		],
		"saved order first, empty groups left out, sites first",
	);
	assert.deepEqual(page.loose.sites.map((item) => item.key), ["site:shop"]);
	assert.deepEqual(page.loose.bookmarks.map((item) => item.key), ["bookmark:es"]);

	const isUp = (item) => item.running || item.openId === "es";
	const filters = buildFilters(page, { isUp });
	assert.deepEqual(
		filters.map((filter) => [filter.id, filter.count]),
		[
			[ALL, 5],
			["group:Funny", 1],
			["group:Trade", 2],
			["running", 2],
			["docker:wf_dev", 1],
			["type:wordpress", 1],
			["type:nextjs", 1],
		],
	);
	assert.deepEqual(filterItems(page, "group:Trade").map((item) => item.key), ["site:blog", "bookmark:tv"]);
	assert.deepEqual(filterItems(page, "running", { isUp }).map((item) => item.key), ["site:blog", "bookmark:es"]);
	assert.deepEqual(filterItems(page, "docker:wf_dev").map((item) => item.key), ["bookmark:es"]);
	assert.deepEqual(filterItems(page, "type:nextjs").map((item) => item.key), ["site:shop"]);
	assert.equal(filterItems(page, ALL).length, 5);
	const one = buildLauncher({ projects: [projects[0]], bookmarks: [] });
	assert.ok(!buildFilters(one).some((filter) => filter.kind === "type"), "one type only: no type chips");
	assert.ok(!buildFilters(one).some((filter) => filter.id === "running"), "all running: no Running chip");
});
