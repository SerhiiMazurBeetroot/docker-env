import { readVersionCatalog } from "../versions.js";
import { versionsForOption } from "../versionChoices.js";
import { extractJson, runCli } from "./run.js";
import { streamLockedCli } from "./stream.js";
import { isSafeDomain } from "./shared.js";

// Changing an existing site's versions (project details → Versions). The shell owns
// the rules (sh/system/webui/webui_versions.sh); this lists choices and starts the change.

export const VERSION_KEYS = {
	wordpress: ["PHP_VERSION", "WP_VERSION"],
	projects: ["PHP_VERSION", "WP_VERSION"],
	bedrock: ["PHP_VERSION"],
	php: ["PHP_VERSION"],
	nextjs: ["NODE_VERSION"],
	directus: ["DIRECTUS_VERSION"],
	elasticsearch: ["ELASTIC_VERSION"],
};

const LABELS = {
	PHP_VERSION: "PHP",
	WP_VERSION: "WordPress",
	NODE_VERSION: "Node.js",
	DIRECTUS_VERSION: "Directus",
	ELASTIC_VERSION: "Elasticsearch",
};

// Same rules as the shell: newer data can not be read by an older version.
export const FORWARD_ONLY = new Set(["DIRECTUS_VERSION", "ELASTIC_VERSION"]);
export const BACKS_UP = new Set(["WP_VERSION", "DIRECTUS_VERSION"]);

const VERSION_VALUE = /^[0-9][0-9A-Za-z.-]{0,30}$/;

export function compareVersions(a, b) {
	const left = String(a).split(".").map((part) => parseInt(part, 10) || 0);
	const right = String(b).split(".").map((part) => parseInt(part, 10) || 0);
	for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
		const diff = (left[i] || 0) - (right[i] || 0);
		if (diff) return diff;
	}
	return 0;
}

// Rows for the page: current value and the versions it can move to.
export function versionRows(type, values = {}, catalog = {}) {
	return (VERSION_KEYS[type] || []).map((key) => {
		const current = values[key] || "";
		let choices = versionsForOption(catalog, key);
		if (FORWARD_ONLY.has(key) && current) choices = choices.filter((item) => compareVersions(item, current) >= 0);
		return {
			key,
			label: LABELS[key] || key,
			current,
			choices,
			forwardOnly: FORWARD_ONLY.has(key),
			backsUp: BACKS_UP.has(key),
		};
	});
}

// { KEY: value } from the page, checked against the site type; null when invalid.
export function cleanVersionChanges(type, changes) {
	const allowed = new Set(VERSION_KEYS[type] || []);
	const entries = Object.entries(changes || {}).filter(([, value]) => value !== "" && value != null);
	if (!entries.length) return null;
	for (const [key, value] of entries) {
		if (!allowed.has(key) || !VERSION_VALUE.test(String(value))) return null;
	}
	return Object.fromEntries(entries.map(([key, value]) => [key, String(value)]));
}

export async function readSiteVersions(domain, signal) {
	if (!isSafeDomain(domain)) return { status: 400, body: { ok: false, error: "Invalid domain" } };
	const result = await runCli(["version", "info", domain], { signal, timeoutMs: 20000 });
	const info = extractJson(result.stdout);
	if (result.code !== 0 || !info?.ok) {
		return { status: 500, body: { ok: false, error: "Could not read the site's versions" } };
	}
	const catalog = readVersionCatalog() || {};
	return {
		status: 200,
		body: {
			ok: true,
			type: info.type,
			running: !!info.running,
			hasDatabase: !!info.hasDatabase,
			rows: versionRows(info.type, info.values, catalog),
			wordpressPhp: catalog.wordpressPhp || {},
		},
	};
}

export function streamVersionChange(domain, type, changes, signal) {
	if (!isSafeDomain(domain)) return { error: { status: 400, body: { ok: false, error: "Invalid domain" } } };
	const clean = cleanVersionChanges(type, changes);
	if (!clean) return { error: { status: 400, body: { ok: false, error: "Pick a version to change to" } } };
	const pairs = Object.entries(clean).map(([key, value]) => `${key}=${value}`);
	return streamLockedCli(["version", "set", domain, ...pairs], `domain:${domain}`, signal, {
		domain,
		action: "versions",
		target: domain,
		// A database backup, an image build and a start: give a slow machine time.
		timeoutMs: 20 * 60 * 1000,
	});
}
