// How sizes and times read everywhere in the Web UI (browser and server). Pure, unit tested.

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

// "512 B", "102 KB", "11.9 MB", "3.00 GB"; "" for anything that is not a size.
export function formatBytes(bytes) {
	const n = Number(bytes);
	if (bytes === null || bytes === "" || !Number.isFinite(n) || n < 0) return "";
	if (n < 1024) return `${Math.round(n)} B`;
	if (n < 1024 ** 2) return `${Math.round(n / 1024)} KB`;
	if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
	return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

// How long ago ISO was: "just now", "5 min ago", "3 h ago", "yesterday", "5 days ago",
// "2 weeks ago", "4 months ago", "over a year ago". A time ahead of now (clock skew) is
// "just now"; "" when it is not a time.
// "in 25 min", "in about 3 h", "in a few minutes" for a time that is now or past (ms).
export function timeUntil(at, now = Date.now()) {
	if (!Number.isFinite(at)) return "";
	const minutes = Math.ceil((at - now) / MINUTE);
	if (minutes <= 5) return "in a few minutes";
	if (minutes < 60) return `in ${minutes} min`;
	return `in about ${Math.round(minutes / 60)} h`;
}

export function timeAgo(iso, now = Date.now()) {
	const then = new Date(iso || "").getTime();
	if (!iso || !Number.isFinite(then)) return "";
	const elapsed = Math.max(0, now - then);
	const minutes = Math.floor(elapsed / MINUTE);
	if (minutes < 1) return "just now";
	if (minutes < 60) return `${minutes} min ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours} h ago`;
	const days = Math.floor(elapsed / DAY);
	if (days === 1) return "yesterday";
	if (days < 14) return `${days} days ago`;
	if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
	if (days < 365) return `${Math.floor(days / 30)} months ago`;
	return "over a year ago";
}
