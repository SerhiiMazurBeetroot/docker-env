import fs from "fs";
import path from "path";
import { composeRelForType, loadProjectCatalog } from "./catalog.js";
import { getCachedSnapshot } from "./cli/cache.js";
import { envDir } from "./cli/shared.js";
import { findComposeDir, readInstanceSites } from "./listSnapshot.js";

// Where a site's files are and what they say, read straight from disk: the Web UI's
// read-only views use this instead of starting the CLI, which takes seconds.
// The rules match sh/project/setup/set_vars.sh.

export const VERSION_KEYS = ["PHP_VERSION", "WP_VERSION", "NODE_VERSION", "NEXTJS_VERSION", "DIRECTUS_VERSION", "ELASTIC_VERSION", "LARAVEL_VERSION"];

export function siteRow(domain) {
	return readInstanceSites().find((item) => item.domain === domain) || null;
}

export function siteRoot(row) {
	return path.join(/*turbopackIgnore: true*/ envDir(), row.type || "", row.domainFull || row.domain);
}

export async function siteComposeDir(row) {
	const catalog = await loadProjectCatalog().catch(() => null);
	return findComposeDir(siteRoot(row), row.type, composeRelForType(catalog, row.type));
}

// Database dumps: wp-database/ for WordPress, database/ for the other types.
export function siteDumpDir(row) {
	return path.join(siteRoot(row), row.type === "wordpress" || row.type === "projects" ? "wp-database" : "database");
}

// KEY=value lines of an .env file; quotes stripped, ${...} values left out.
export function parseEnvValues(text, keys) {
	const wanted = new Set(keys);
	const values = {};
	for (const line of String(text || "").split(/\r?\n/)) {
		const eq = line.indexOf("=");
		if (eq <= 0) continue;
		const key = line.slice(0, eq).trim();
		if (!wanted.has(key) || key in values) continue;
		const value = line.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, "$2");
		if (value && !value.includes("$")) values[key] = value;
	}
	return values;
}

// The site's versions: its row in instances.json, or its .env for a row saved before
// docker-env kept them there.
export async function siteVersions(row) {
	if (row.versions && Object.keys(row.versions).length) return row.versions;
	try {
		const dir = await siteComposeDir(row);
		return parseEnvValues(fs.readFileSync(path.join(dir, ".env"), "utf8"), VERSION_KEYS);
	} catch {
		return {};
	}
}

// From the dashboard's last snapshot (refreshed every few seconds): no docker call here.
export function siteRunning(domain) {
	const project = (getCachedSnapshot()?.projects || []).find((item) => item.domain === domain);
	return !!project?.running;
}

// Running state of the site's database container, when the snapshot lists it.
export function siteDatabaseRunning(domain) {
	const project = (getCachedSnapshot()?.projects || []).find((item) => item.domain === domain);
	if (!project) return false;
	const db = (project.services || []).find((item) => /mysql|mariadb|postgres|(^|[-_])db$/i.test(item.service || item.name || ""));
	return db ? !!db.running : !!project.running;
}
