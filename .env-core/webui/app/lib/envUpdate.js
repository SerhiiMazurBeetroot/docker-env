// docker-env updates, browser-safe helpers shared by the release notice and
// Settings → Updates. The data comes from .env-core/data/env-update.json
// (sh/system/updates/env_update.sh).

export const CHECK_EVERY_MS = 24 * 60 * 60 * 1000;

// Commit titles follow "ADD | area | text", "FIX | ...", "UPDATE | ...".
export function commitKind(subject) {
	const head = String(subject || "")
		.split("|")[0]
		.trim()
		.toUpperCase();
	if (head === "ADD") return "feature";
	if (head === "FIX") return "fix";
	return "change";
}

// The text after the "KIND | area |" prefix, for lists.
export function commitText(subject) {
	const parts = String(subject || "").split("|");
	return parts.length >= 3 ? parts.slice(2).join("|").trim() : String(subject || "").trim();
}

export function commitSummary(commits = []) {
	const summary = { features: 0, fixes: 0, changes: 0 };
	for (const commit of commits || []) {
		const kind = commitKind(commit?.subject);
		if (kind === "feature") summary.features += 1;
		else if (kind === "fix") summary.fixes += 1;
		else summary.changes += 1;
	}
	return summary;
}

function plural(count, one, many) {
	return `${count} ${count === 1 ? one : many}`;
}

// "3 features, 5 fixes and 2 changes".
export function summaryText(summary) {
	const parts = [];
	if (summary.features) parts.push(plural(summary.features, "feature", "features"));
	if (summary.fixes) parts.push(plural(summary.fixes, "fix", "fixes"));
	if (summary.changes) parts.push(plural(summary.changes, "change", "changes"));
	if (parts.length < 2) return parts[0] || "";
	return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export function isStale(data, now = Date.now()) {
	const at = Date.parse(data?.checkedAt || "");
	return !Number.isFinite(at) || now - at > CHECK_EVERY_MS;
}

// "today", "yesterday", "3 days ago", "2 months ago".
export function daysAgo(value, now = Date.now()) {
	const at = Date.parse(value || "");
	if (!Number.isFinite(at)) return "";
	const days = Math.max(0, Math.floor((now - at) / 86400000));
	if (days === 0) return "today";
	if (days === 1) return "yesterday";
	if (days < 30) return `${days} days ago`;
	const months = Math.floor(days / 30);
	if (months < 12) return months === 1 ? "a month ago" : `${months} months ago`;
	const years = Math.floor(days / 365);
	return years <= 1 ? "a year ago" : `${years} years ago`;
}

// True when the dotted version a is newer than b (3.1.0 > 3.0.9).
export function isNewerVersion(a, b) {
	const left = String(a || "").split(".").map((part) => parseInt(part, 10) || 0);
	const right = String(b || "").split(".").map((part) => parseInt(part, 10) || 0);
	for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
		if ((left[i] || 0) !== (right[i] || 0)) return (left[i] || 0) > (right[i] || 0);
	}
	return false;
}

// What the notice shows, from the status file (null before the first check).
export function noticeState(data) {
	if (!data) return { ready: false, available: false, current: "", releaseIsNew: false };
	const behind = Number(data.behind) || 0;
	const release = data.release && data.release.tag ? data.release : null;
	return {
		ready: true,
		current: data.current || "",
		available: behind > 0,
		behind,
		summary: summaryText(commitSummary(data.commits)),
		release,
		releaseIsNew: Boolean(release && isNewerVersion(release.tag, data.current)),
		releasesUrl: data.repo ? `https://github.com/${data.repo}/releases` : "",
	};
}
