// Export and import rules shared by the page and the server
// (sh/system/webui/webui_export.sh).

// Site types that can be exported (the same as Clone and Snapshots).
export const EXPORT_TYPES = new Set(["wordpress", "projects", "bedrock", "php", "nextjs", "directus"]);

export const EXPORT_SUFFIX = ".docker-env.tar";

// <name>-<YYYY-MM-DD-HHMMSS>[-n].docker-env.tar, as the shell names exports.
const EXPORT_NAME_RE = /^([a-z0-9][a-z0-9-]*)-(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})(\d{2})(?:-\d{1,3})?\.docker-env\.tar$/;

export function isExportName(name) {
	return EXPORT_NAME_RE.test(String(name ?? ""));
}

// The site name and export time in an export's file name, or null.
export function parseExportName(name) {
	const match = EXPORT_NAME_RE.exec(String(name ?? ""));
	if (!match) return null;
	return { site: match[1], created: `${match[2]}T${match[3]}:${match[4]}:${match[5]}` };
}

// The name to suggest for an imported site: the exported one, from the file name. Works
// for a renamed download too ("blog-2026-12-09-101500.docker-env (1).tar" keeps "blog").
export function suggestImportName(fileName) {
	const base = String(fileName ?? "")
		.toLowerCase()
		.replace(/\s*\(\d+\)/g, "")
		.replace(/\.docker-env\.tar$|\.tar$/, "");
	const site = base.replace(/-\d{4}-\d{2}-\d{2}-\d{6}(-\d{1,3})?$/, "").replace(/\.docker-env$/, "");
	const clean = site
		.replace(/[^a-z0-9-]/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 63);
	return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(clean) ? clean : "";
}
