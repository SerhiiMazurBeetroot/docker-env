"use client";

import { useEffect, useSyncExternalStore } from "react";

/*
 * Your links, shared by the Links page and the command palette:
 * one copy in this module, loaded from /api/links when the first of them shows and
 * again when it is older than STALE_MS or something changed it.
 *
 *   const { links, favorites, opens, suggestions, docker, loaded, error } = useLinks();
 *   await saveLink({ name, url, group, favorite });
 *   await setFavorite("site:blog", true);
 *   await setItemGroup("link:jellyfin", "Media");
 *
 * useLinkStatus() checks the links on this machine (up / down) every STATUS_MS while
 * a page that shows them is open.
 */

const STALE_MS = 30 * 1000;
const STATUS_MS = 30 * 1000;

const EMPTY = { links: [], favorites: [], groups: [], siteGroups: {}, containers: {}, opens: {}, suggestions: [], dismissed: 0, docker: true, loaded: false, error: "" };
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

export function reloadLinks() {
	if (loading) return loading;
	loading = fetch("/api/links", { cache: "no-store" })
		.then(async (response) => {
			const body = await response.json().catch(() => ({}));
			if (!response.ok || !body.ok) throw new Error(body.error || "Could not load your links");
			loadedAt = Date.now();
			set({
				links: body.links || [],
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

export default function useLinks() {
	const value = useSyncExternalStore(subscribe, () => state, () => EMPTY);
	useEffect(() => {
		if (Date.now() - loadedAt > STALE_MS) reloadLinks();
	}, []);
	return value;
}

async function send(url, method, body) {
	const response = await fetch(url, {
		method,
		headers: body ? { "Content-Type": "application/json" } : undefined,
		body: body ? JSON.stringify(body) : undefined,
	});
	const data = await response.json().catch(() => ({}));
	if (!response.ok || !data.ok) throw new Error(data.error || "Could not save");
	await reloadLinks();
	return data;
}

// A new link (no id) or changes to one (with id).
export function saveLink({ id, ...fields }) {
	return id ? send(`/api/links/${encodeURIComponent(id)}`, "PATCH", fields) : send("/api/links", "POST", fields);
}

export function removeLink(id) {
	return send(`/api/links/${encodeURIComponent(id)}`, "DELETE");
}

// Stars or unstars "site:<domain>" or "link:<id>"; shown at once, then saved.
export function setFavorite(key, on) {
	const rest = state.favorites.filter((item) => item !== key);
	set({ favorites: on ? [...rest, key] : rest });
	return send("/api/links/favorites", "POST", { key, on });
}

export function orderFavorites(keys) {
	set({ favorites: keys });
	return send("/api/links/favorites", "PUT", { keys });
}

// Puts "site:<domain>" or "link:<id>" in a group ("" takes it out); shown at once.
export function setItemGroup(key, group) {
	const name = String(group || "").trim();
	if (key.startsWith("site:")) {
		const siteGroups = { ...state.siteGroups };
		if (name) siteGroups[key.slice(5)] = name;
		else delete siteGroups[key.slice(5)];
		set({ siteGroups });
	} else {
		set({ links: state.links.map((link) => (`link:${link.id}` === key ? { ...link, group: name } : link)) });
	}
	if (name && !state.groups.some((item) => item.toLowerCase() === name.toLowerCase())) set({ groups: [...state.groups, name] });
	return send("/api/links/groups", "POST", { key, group: name });
}

export function renameGroup(from, to) {
	return send("/api/links/groups", "PATCH", { from, to });
}

export function orderGroups(names) {
	set({ groups: names });
	return send("/api/links/groups", "PUT", { names });
}

// Takes everything out of the group; the sites and links stay.
export function deleteGroup(name) {
	return send("/api/links/groups", "DELETE", { name });
}

export function hideSuggestion(key) {
	set({ suggestions: state.suggestions.filter((item) => item.key !== key) });
	return send("/api/links/suggestions", "POST", { key });
}

export function showHiddenSuggestions() {
	return send("/api/links/suggestions", "DELETE");
}

let status = {};
const statusListeners = new Set();
let statusUsers = 0;
let statusTimer = null;

async function checkStatus() {
	if (typeof document !== "undefined" && document.hidden) return;
	try {
		const response = await fetch("/api/links/status", { cache: "no-store" });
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

// { "<id>": "up" | "down" | "unknown" }; a link not on this machine has no entry.
export function useLinkStatus(enabled = true) {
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

// Checks again now (after adding or changing a link).
export function refreshLinkStatus() {
	return checkStatus();
}
