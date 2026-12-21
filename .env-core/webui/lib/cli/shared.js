import { writeSiteNotice } from "../diagnostics.js";

export const ACTIONS = new Set(["start", "stop", "restart", "rebuild", "delete", "install"]);
export const CREATE_OPTION_KEYS = new Set([
	"PHP_VERSION",
	"WP_VERSION",
	"NODE_VERSION",
	"NEXTJS_VERSION",
	"DIRECTUS_VERSION",
	"LARAVEL_VERSION",
	"ELASTIC_VERSION",
	"DB_NAME",
	"TABLE_PREFIX",
	"EMPTY_CONTENT",
	"MULTISITE",
]);
export const BULK_ACTIONS = new Set(["start", "stop"]);
export const SYSTEM_IDS = new Set(["nginx", "dozzle", "backups"]);
export const SYSTEM_ACTIONS = new Set(["start", "stop", "restart", "rebuild", "clear-logs", "clear-deleted", "clear-all"]);
// Rebuild and Clear logs are Nginx's only (Reset SSL stays in the terminal: it needs sudo
// and stops the Web UI's own containers).
export const NGINX_ONLY_ACTIONS = new Set(["rebuild", "clear-logs"]);
// "backups" is no container: Clear backups (deleted sites' or all) is all it does.
export const BACKUPS_ACTIONS = new Set(["clear-deleted", "clear-all"]);
export const SERVICE_ACTIONS = new Set(["start", "stop"]);
export const SYSTEM_CONTAINERS = new Set(["nginx-proxy", "nginx-dozzle", "nginx-webui", "nginx-mkcert"]);
export const ACTION_TIMEOUT_MS = 5 * 60 * 1000;

export const locks = new Set();

export { dataDir, envDir } from "../paths.js";

export function isSafeDomain(domain) {
	return /^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/.test(domain || "");
}

export function isSafeCreateOption(value) {
	return /^[A-Za-z0-9._-]{1,64}$/.test(value || "");
}

export function isSafeBulkScope(scope) {
	return /^(all|running|stopped|[A-Za-z][A-Za-z0-9_-]{0,32})$/.test(scope || "");
}

export function isSafeServiceName(name) {
	return /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(name || "");
}

export function isSafeContainerName(name) {
	return /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(name || "");
}

function isComposeNoise(line) {
	return (
		/^#\d+\b/.test(line) ||
		/^(Container|Volume|Network|Image)\s/.test(line) ||
		/\b(Creating|Created|Starting|Started|Recreate|Recreated|Built|CACHED)\b/.test(line) ||
		/^(exporting|writing image|naming to|transferring|resolving provenance|DONE )\b/.test(line) ||
		/platform \(linux\//.test(line) ||
		/Compose now can delegate build/.test(line) ||
		/COMPOSE_BAKE/.test(line) ||
		// Docker CLI logfmt notes, e.g. `time="…" level=warning msg="… attribute `version` is obsolete"`.
		/^time="[^"]*"\s+level=(warning|info|debug)\b/.test(line) ||
		/^(WARN|INFO)\[\d+\]/.test(line)
	);
}

// The one line that explains a failed CLI run, for the card and the diagnostics log.
// Pick the cause, not the last word: cleanup after a failure prints more errors and warnings.
//   1. A docker/build failure ("failed to solve: …", "Error response from daemon: …"),
//      with a tool error code such as ERR_PNPM_IGNORED_BUILDS appended when one was printed.
//   2. Otherwise the first shell `[ERROR]` line (ECHO_ERROR); later ones are usually fallout.
//   3. Otherwise the last line that is not compose progress or a docker note.
export function failureLine(log, fallback) {
	const lines = String(log || "")
		.replace(/\u001b\[[0-9;]*m/g, "")
		.split("\n")
		.map((line) => line.trim())
		.filter(Boolean);
	const clip = (text) => text.slice(0, 500);

	const tool = [...lines].reverse().find((line) => /^(failed to solve:|Error response from daemon:)/.test(line));
	if (tool) {
		const code = lines.map((line) => line.match(/\b(ERR_[A-Z0-9_]+)\b/)?.[1]).find(Boolean);
		return clip(code && !tool.includes(code) ? `${tool} (${code})` : tool);
	}

	for (const line of lines) {
		const match = line.match(/^(?:🛑\s*)?\[ERROR\]\s*(.+)$/);
		if (match && match[1].trim()) return clip(match[1].trim());
	}

	for (let i = lines.length - 1; i >= 0; i -= 1) {
		const cleaned = lines[i].replace(/^🛑\s*/, "").trim();
		if (!cleaned || isComposeNoise(cleaned)) continue;
		return clip(cleaned);
	}
	return clip(String(fallback || "Command failed"));
}

export function recordLastAction(domain, action, ok, message = "") {
	if (!domain) return;
	writeSiteNotice(domain, { action, ok, message });
}
