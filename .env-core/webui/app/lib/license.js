"use client";

import { useEffect, useSyncExternalStore } from "react";

/*
 * The PRO license and plugin as the server sees them (GET /api/license, lib/pro.js), read
 * once per page load and shared by every component:
 *   { loading, status: "none" | "unconfigured" | "invalid" | "expired" | "active",
 *     license: { email, plan, expires, features } | null, plugin: { installed, version, compatible } }
 * setLicenseState() puts in a fresh answer (after saving or removing a license).
 * PRO is developer-only for now: pass enabled = features.pro (from useSnapshot), so other
 * users never ask; their status stays "none".
 */
const LOADING = { loading: true, status: "none", license: null, plugin: { installed: false } };
const OFF = { ...LOADING, loading: false };
const listeners = new Set();
let state = LOADING;
let request = null;

function emit(next) {
	state = next;
	for (const listener of listeners) listener();
}

export function setLicenseState(body) {
	emit({ loading: false, status: body?.status || "none", license: body?.license || null, plugin: body?.plugin || { installed: false } });
}

function load() {
	if (request) return request;
	request = fetch("/api/license", { cache: "no-store" })
		.then((response) => response.json())
		.then((body) => setLicenseState(body?.ok ? body : null))
		.catch(() => setLicenseState(null));
	return request;
}

function subscribe(listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function useLicense(enabled = true) {
	const value = useSyncExternalStore(
		subscribe,
		() => state,
		() => LOADING,
	);
	useEffect(() => {
		if (enabled) load();
	}, [enabled]);
	return enabled ? value : OFF;
}

export function licenseHasFeature(value, id) {
	if (value?.status !== "active") return false;
	const features = value.license?.features || [];
	return features.includes("*") || features.includes(id);
}
