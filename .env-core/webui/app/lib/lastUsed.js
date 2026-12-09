// The cards' "last used": when a site last started, stopped or was seen running
// (lib/lastUsed.js keeps it). Stopped sites show it; one unused for IDLE_DAYS is "unused".

export const IDLE_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

// "today", "yesterday", "5 days ago", "3 weeks ago", "4 months ago", "over a year ago".
export function usedAgo(iso, now = Date.now()) {
	const then = new Date(iso).getTime();
	if (!iso || !Number.isFinite(then)) return "";
	const days = Math.floor(Math.max(0, now - then) / DAY);
	if (days < 1) return "today";
	if (days === 1) return "yesterday";
	if (days < 14) return `${days} days ago`;
	if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
	if (days < 365) return `${Math.floor(days / 30)} months ago`;
	return "over a year ago";
}

// Days since the site was last used, or null when that is not known.
export function idleDays(project, now = Date.now()) {
	const then = new Date(project?.lastUsed?.at || "").getTime();
	if (!Number.isFinite(then)) return null;
	return Math.floor(Math.max(0, now - then) / DAY);
}

// Stopped and not used for IDLE_DAYS or more.
export function isIdle(project, now = Date.now()) {
	if (!project || project.running) return false;
	const days = idleDays(project, now);
	return days != null && days >= IDLE_DAYS;
}

// The line a stopped card shows, and its tooltip; empty while running or not known.
export function lastUsedLine(project, now = Date.now()) {
	if (!project || project.running || !project.lastUsed?.at) return { text: "", title: "", idle: false };
	const ago = usedAgo(project.lastUsed.at, now);
	const date = new Date(project.lastUsed.at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
	const how = project.lastUsed.estimate
		? `Last used: about ${date}, estimated from the site's files (it was made before docker-env kept this)`
		: `Last started, stopped or seen running: ${date}`;
	return { text: `used ${ago}`, title: how, idle: isIdle(project, now) };
}
