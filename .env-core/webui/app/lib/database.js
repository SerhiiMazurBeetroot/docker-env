import { stripAnsi, visibleLog } from "./logs.js";

// Helpers for the database modal. Pure functions, unit tested.

export function formatBytes(bytes) {
	const n = Number(bytes);
	if (!Number.isFinite(n) || n < 0) return "";
	if (n < 1024) return `${n} B`;
	if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
	if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
	return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

// "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", then the date.
export function timeAgo(iso, now = Date.now()) {
	const then = new Date(iso).getTime();
	if (!Number.isFinite(then)) return "";
	const seconds = Math.max(0, Math.round((now - then) / 1000));
	if (seconds < 60) return "just now";
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return `${minutes} min ago`;
	const hours = Math.round(minutes / 60);
	if (hours < 24) return `${hours} h ago`;
	const days = Math.round(hours / 24);
	if (days === 1) return "yesterday";
	if (days < 7) return `${days} days ago`;
	return new Date(then).toLocaleDateString();
}

// The line that explains a failed run: the first [ERROR] line, else the last non-empty one.
export function failureReason(log) {
	const lines = stripAnsi(String(log || ""))
		.split("\n")
		.map((line) => line.replace(/^🛑\s*/, "").trim())
		.filter(Boolean);
	for (const line of lines) {
		const match = line.match(/^\[ERROR\]\s*(.+)$/);
		if (match) return match[1].trim();
	}
	return lines.at(-1) || "";
}

// Last two parts of a folder path, e.g. "dev.blog.local/wp-database".
export function shortFolder(dir) {
	const parts = String(dir || "").split("/").filter(Boolean);
	return parts.slice(-2).join("/");
}

// "8 s", "1 min 5 s", "12 min".
export function formatDuration(ms) {
	const seconds = Math.max(0, Math.round(Number(ms) / 1000));
	if (!Number.isFinite(seconds)) return "";
	if (seconds < 60) return `${seconds} s`;
	const minutes = Math.floor(seconds / 60);
	const rest = seconds % 60;
	if (minutes < 10) return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
	return `${Math.round(seconds / 60)} min`;
}

// Per-site activity history for the database modal, newest first, at most ACTIVITY_MAX entries.
export const ACTIVITY_MAX = 20;

export function addActivity(list, entry) {
	return [entry, ...(list || []).filter((item) => item.id !== entry.id)].slice(0, ACTIVITY_MAX);
}

export function updateActivity(list, id, patch) {
	return (list || []).map((item) => (item.id === id ? { ...item, ...patch } : item));
}

// Activity history is kept in this browser (localStorage) so it survives a page reload.
export const ACTIVITY_STORAGE_KEY = "docker-env-database-activity";
export const ACTIVITY_LOG_MAX = 20000;
export const INTERRUPTED_NOTE =
	"This was running when the page reloaded, and the Web UI no longer knows how it ended (it may have restarted since). Check the saved copies, or run it again.";

function browserStorage() {
	try {
		return globalThis.localStorage || null;
	} catch {
		return null;
	}
}

// Saved form: per site, at most ACTIVITY_MAX entries, each log cut to its last ACTIVITY_LOG_MAX characters.
export function trimActivityForStorage(data) {
	const out = {};
	for (const [domain, list] of Object.entries(data || {})) {
		if (!Array.isArray(list) || !list.length) continue;
		out[domain] = list.slice(0, ACTIVITY_MAX).map((entry) => {
			const log = String(entry.log || "");
			const { percent, ...rest } = entry;
			return log.length > ACTIVITY_LOG_MAX ? { ...rest, log: `…\n${log.slice(-ACTIVITY_LOG_MAX)}` } : rest;
		});
	}
	return out;
}

// A task still "running" in saved history lost its page: mark it interrupted.
export function restoreActivity(data) {
	const out = {};
	for (const [domain, list] of Object.entries(data || {})) {
		if (!Array.isArray(list)) continue;
		out[domain] = list
			.filter((entry) => entry && typeof entry === "object" && entry.id && entry.kind)
			.slice(0, ACTIVITY_MAX)
			.map((entry) => (entry.state === "running" ? { ...entry, state: "interrupted", error: INTERRUPTED_NOTE } : entry));
	}
	return out;
}

export function loadActivity(storage = browserStorage()) {
	try {
		const raw = storage?.getItem(ACTIVITY_STORAGE_KEY);
		return raw ? restoreActivity(JSON.parse(raw)) : {};
	} catch {
		return {};
	}
}

export function saveActivity(data, storage = browserStorage()) {
	try {
		const trimmed = trimActivityForStorage(data);
		if (Object.keys(trimmed).length) storage?.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(trimmed));
		else storage?.removeItem(ACTIVITY_STORAGE_KEY);
	} catch {
		// Full or blocked storage: the history still works for this page.
	}
}

// Entries cut off by a page reload: interrupted ones, and ones picked up again that still run.
export function needsServerSync(list) {
	return (list || []).some((entry) => entry.state === "interrupted" || (entry.state === "running" && entry.resumed));
}

// Brings entries cut off by a reload up to date from the server's task list (GET .../database/tasks):
// still running -> running again with the output so far; finished -> the real result and log;
// unknown to the server -> interrupted. Entries this page is running itself are left alone.
export function mergeServerTasks(list, serverTasks = []) {
	const byId = new Map((serverTasks || []).map((task) => [String(task.taskId), task]));
	return (list || []).map((entry) => {
		const cutOff = entry.state === "interrupted" || (entry.state === "running" && entry.resumed);
		if (!cutOff) return entry;
		const task = byId.get(String(entry.id));
		if (!task) {
			return entry.state === "interrupted" ? entry : { ...entry, state: "interrupted", resumed: false, error: INTERRUPTED_NOTE };
		}
		// The server keeps the raw CLI output; show it the way the live console does (no colour codes).
		const log = visibleLog(task.log || "");
		if (task.state === "running") {
			return { ...entry, state: "running", resumed: true, error: "", log };
		}
		const failed = task.state !== "ok";
		return {
			...entry,
			state: failed ? "failed" : "ok",
			resumed: false,
			ended: task.ended || Date.now(),
			log,
			error: failed ? task.error || failureReason(task.log) || "Failed" : "",
		};
	});
}

