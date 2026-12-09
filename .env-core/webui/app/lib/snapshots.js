// Site snapshot rules shared by the page and the server (sh/system/webui/webui_snapshots.sh).

// Types whose content is in the site's files (the same as Clone).
export const SNAPSHOT_TYPES = new Set(["wordpress", "projects", "bedrock", "php", "nextjs", "directus"]);

// What a snapshot holds, per type, for the tab.
export const SNAPSHOT_HOLDS = {
	wordpress: "wp-content (themes, plugins, uploads) and the database",
	projects: "wp-content (themes, plugins, uploads) and the database",
	bedrock: "the app folder and the database",
	php: "the app folder",
	nextjs: "the project files (not node_modules or .next)",
	directus: "the backend folder (uploads, extensions) and the database",
};

const ID_RE = /^\d{4}-\d{2}-\d{2}-\d{6}(-\d{1,3})?$/;

export function isSafeSnapshotId(id) {
	return ID_RE.test(String(id ?? ""));
}

// One line of up to 80 characters, as the shell keeps it.
export function cleanSnapshotName(value) {
	return String(value ?? "")
		.replace(/[\u0000-\u001f\u007f]/g, "")
		.slice(0, 80)
		.trim();
}

// Versions that differ between a snapshot and the site now: [{ key, then, now }].
export function versionChanges(then = {}, now = {}) {
	return Object.keys(then || {})
		.filter((key) => then[key] && then[key] !== (now || {})[key])
		.map((key) => ({ key, then: then[key], now: (now || {})[key] || "" }));
}
