"use client";

import { useEffect, useSyncExternalStore } from "react";

/*
 * Your bookmarks, shared by the Bookmarks page and the command palette:
 * one copy in this module, loaded from /api/bookmarks when the first of them shows and
 * again when it is older than STALE_MS or something changed it.
 *
 *   const { bookmarks, favorites, opens, suggestions, docker, loaded, error } = useBookmarks();
 *   await saveBookmark({ name, url, group, favorite });
 *   await setFavorite("site:blog", true);
 *   await setItemGroup("bookmark:jellyfin", "Media");
 *
 * useBookmarkStatus() checks the bookmarks on this machine (up / down) every STATUS_MS while
 * a page that shows them is open.
 */

const STALE_MS = 30 * 1000;
const STATUS_MS = 30 * 1000;

const EMPTY = { bookmarks: [], favorites: [], groups: [], siteGroups: {}, containers: {}, opens: {}, suggestions: [], dismissed: 0, docker: true, loaded: false, error: "" };
let state = EMPTY;
let loadedAt = 0;
let loading = null;
const listeners = new Set();

function set(next) {
	state = { ...state, ...next };
	for (const listener of listeners) listener();
}

function subscribe(listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function reloadBookmarks() {
	if (loading) return loading;
	loading = fetch("/api/bookmarks", { cache: "no-store" })
		.then(async (response) => {
			const body = await response.json().catch(() => ({}));
			if (!response.ok || !body.ok) throw new Error(body.error || "Could not load your bookmarks");
			loadedAt = Date.now();
			set({
				bookmarks: body.bookmarks || [],
				favorites: body.favorites || [],
				groups: body.groups || [],
				siteGroups: body.siteGroups || {},
				containers: body.containers || {},
				opens: body.opens || {},
				suggestions: body.suggestions || [],
				dismissed: body.dismissed || 0,
				docker: body.docker !== false,
				loaded: true,
				error: "",
			});
		})
		.catch((err) => set({ loaded: true, error: err.message }))
		.finally(() => {
			loading = null;
		});
	return loading;
}

// `enabled`: false while Bookmarks is off (a developer feature for now): nothing is loaded.
export default function useBookmarks(enabled = true) {
	const value = useSyncExternalStore(subscribe, () => state, () => EMPTY);
	useEffect(() => {
		if (enabled && Date.now() - loadedAt > STALE_MS) reloadBookmarks();
	}, [enabled]);
	return enabled ? value : EMPTY;
}

async function send(url, method, body) {
	const response = await fetch(url, {
		method,
		headers: body ? { "Content-Type": "application/json" } : undefined,
		body: body ? JSON.stringify(body) : undefined,
	});
	const data = await response.json().catch(() => ({}));
	if (!response.ok || !data.ok) throw new Error(data.error || "Could not save");
	await reloadBookmarks();
	return data;
}

// A new bookmark (no id) or changes to one (with id).
export function saveBookmark({ id, ...fields }) {
	return id ? send(`/api/bookmarks/${encodeURIComponent(id)}`, "PATCH", fields) : send("/api/bookmarks", "POST", fields);
}

export function removeBookmark(id) {
	return send(`/api/bookmarks/${encodeURIComponent(id)}`, "DELETE");
}

// Stars or unstars "site:<domain>" or "bookmark:<id>"; shown at once, then saved.
export function setFavorite(key, on) {
	const rest = state.favorites.filter((item) => item !== key);
	set({ favorites: on ? [...rest, key] : rest });
	return send("/api/bookmarks/favorites", "POST", { key, on });
}

export function orderFavorites(keys) {
	set({ favorites: keys });
	return send("/api/bookmarks/favorites", "PUT", { keys });
}

// Puts "site:<domain>" or "bookmark:<id>" in a group ("" takes it out); shown at once.
export function setItemGroup(key, group) {
	const name = String(group || "").trim();
	if (key.startsWith("site:")) {
		const siteGroups = { ...state.siteGroups };
		if (name) siteGroups[key.slice(5)] = name;
		else delete siteGroups[key.slice(5)];
		set({ siteGroups });
	} else {
		set({ bookmarks: state.bookmarks.map((bookmark) => (`bookmark:${bookmark.id}` === key ? { ...bookmark, group: name } : bookmark)) });
	}
	if (name && !state.groups.some((item) => item.toLowerCase() === name.toLowerCase())) set({ groups: [...state.groups, name] });
	return send("/api/bookmarks/groups", "POST", { key, group: name });
}

export function renameGroup(from, to) {
	return send("/api/bookmarks/groups", "PATCH", { from, to });
}

export function orderGroups(names) {
	set({ groups: names });
	return send("/api/bookmarks/groups", "PUT", { names });
}

// Takes everything out of the group; the sites and bookmarks stay.
export function deleteGroup(name) {
	return send("/api/bookmarks/groups", "DELETE", { name });
}

export function hideSuggestion(key) {
	set({ suggestions: state.suggestions.filter((item) => item.key !== key) });
	return send("/api/bookmarks/suggestions", "POST", { key });
}

export function showHiddenSuggestions() {
	return send("/api/bookmarks/suggestions", "DELETE");
}

let status = {};
const statusListeners = new Set();
let statusUsers = 0;
let statusTimer = null;

async function checkStatus() {
	if (typeof document !== "undefined" && document.hidden) return;
	try {
		const response = await fetch("/api/bookmarks/status", { cache: "no-store" });
		const body = await response.json().catch(() => ({}));
		if (!response.ok || !body.ok) return;
		status = body.status || {};
		for (const listener of statusListeners) listener();
	} catch {
		// keep the last answer
	}
}

function subscribeStatus(listener) {
	statusListeners.add(listener);
	return () => statusListeners.delete(listener);
}

// { "<id>": "up" | "down" | "unknown" }; a bookmark not on this machine has no entry.
export function useBookmarkStatus(enabled = true) {
	const value = useSyncExternalStore(subscribeStatus, () => status, () => status);
	useEffect(() => {
		if (!enabled) return undefined;
		statusUsers += 1;
		if (statusUsers === 1) {
			checkStatus();
			statusTimer = window.setInterval(checkStatus, STATUS_MS);
		}
		return () => {
			statusUsers -= 1;
			if (statusUsers === 0) {
				window.clearInterval(statusTimer);
				statusTimer = null;
			}
		};
	}, [enabled]);
	return value;
}

// Checks again now (after adding or changing a bookmark).
export function refreshBookmarkStatus() {
	return checkStatus();
}
