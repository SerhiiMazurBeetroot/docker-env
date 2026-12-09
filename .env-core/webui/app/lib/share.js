// Share links: rules shared by the browser and the server.

export const SHARE_ACTIONS = new Set(["start", "stop"]);

// A Cloudflare quick tunnel address, the only kind the shell makes.
export function isTunnelUrl(url) {
	return /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(String(url || ""));
}

// "12 min", "2 h 5 min" since STARTED (ISO time), for "shared for …".
export function sharedFor(started, now = Date.now()) {
	const at = Date.parse(started || "");
	if (!Number.isFinite(at)) return "";
	const minutes = Math.max(0, Math.floor((now - at) / 60000));
	if (minutes < 1) return "less than a minute";
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	return rest ? `${hours} h ${rest} min` : `${hours} h`;
}
