// Crash alerts in the browser: the wording, the browser-notification setting and dismissing.
// The server side is lib/crashes.js.

export const CRASH_NOTIFY_KEY = "docker-env:crash-notifications";

// "wordpress stopped: out of memory", "node exited with code 1 · 3 times".
export function crashText(crash) {
	if (!crash) return "";
	const what = crash.oom ? "ran out of memory" : `exited with code ${crash.exitCode}`;
	const times = crash.count > 1 ? ` · ${crash.count} times` : "";
	return `${crash.service || crash.container} ${what}${times}`;
}

// A key for one crash, so the same one is announced once.
export function crashKey(domain, crash) {
	return crash ? `${domain}|${crash.container}|${crash.at}` : "";
}

// Crashes in `projects` not in `seen` (a Set of crashKey values).
export function newCrashes(projects, seen) {
	return (projects || []).filter((project) => project.crash && !seen.has(crashKey(project.domain, project.crash)));
}

export function readCrashNotify() {
	try {
		return localStorage.getItem(CRASH_NOTIFY_KEY) === "1";
	} catch {
		return false;
	}
}

export function writeCrashNotify(on) {
	try {
		localStorage.setItem(CRASH_NOTIFY_KEY, on ? "1" : "0");
	} catch {
		// private mode: the toast still shows
	}
}

export async function dismissCrash(domain) {
	const response = await fetch(`/api/projects/${encodeURIComponent(domain)}/crash`, { method: "DELETE" });
	return response.ok;
}
