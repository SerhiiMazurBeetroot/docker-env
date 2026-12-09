// Crash alerts: a site's container that stops on its own (a non-zero exit or out of
// memory) and not because someone stopped, restarted or rebuilt the site.
//
// One watcher per Web UI server follows `docker events` and keeps the alerts in
//   data/crashes.json   {"<domain>": {service, container, exitCode, oom, at, count}}
// The snapshot reads the file, so every open page sees an alert, including pages
// opened after the crash. An alert goes away when dismissed, when the site is stopped
// or restarted on purpose, or once its container runs again for a while.
import fs from "fs";
import path from "path";
import { spawn } from "child_process";

// A stop, kill or restart (compose sends kill, then the container dies) within this
// long before an exit makes that exit intentional.
const INTENT_MS = 30 * 1000;
// After a container that crashed is running again (a restart policy, or the user
// started it), the alert stays this long so a crash loop is still seen.
const SHOW_RUNNING_MS = 15 * 60 * 1000;

function dataDir() {
	const envDir = process.env.ENV_DIR || process.env.DOCKER_ENV_DIR || path.resolve(process.cwd(), "../..");
	return path.join(/*turbopackIgnore: true*/ envDir, ".env-core", "data");
}

export function crashesFile(root = dataDir()) {
	return path.join(root, "crashes.json");
}

export function readCrashes(root = dataDir()) {
	try {
		const data = JSON.parse(fs.readFileSync(crashesFile(root), "utf8"));
		return data && typeof data === "object" && !Array.isArray(data) ? data : {};
	} catch {
		return {};
	}
}

function writeCrashes(data, root = dataDir()) {
	const file = crashesFile(root);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const tmp = `${file}.tmp.${process.pid}`;
	fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
	fs.renameSync(tmp, file);
}

export function dismissCrash(domain, root = dataDir()) {
	const data = readCrashes(root);
	if (!data[domain]) return false;
	delete data[domain];
	writeCrashes(data, root);
	return true;
}

// The site a container belongs to: its name is <domain> or <domain>-<service>. The
// longest match wins, so wp-test-mysql belongs to wp-test and not to wp.
export function siteForContainer(name, domains) {
	let best = "";
	for (const domain of domains || []) {
		if ((name === domain || name.startsWith(`${domain}-`)) && domain.length > best.length) best = domain;
	}
	// The share tunnel is ours, not part of the site.
	if (best && name === `${best}-share`) return "";
	return best;
}

// The alert for a site's card, or null. services are the snapshot's ({name, running}).
export function crashFor(domain, services, now = Date.now(), root = dataDir()) {
	const entry = readCrashes(root)[domain];
	if (!entry) return null;
	const service = (services || []).find((item) => item.name === entry.container);
	const running = Boolean(service?.running);
	if (running && now - Date.parse(entry.at) > SHOW_RUNNING_MS) return null;
	return { ...entry, running };
}

/*
 * Turns docker events into alerts. Pure, apart from the store it is given, so the rules
 * are testable: feed(event) returns the domain whose alert changed, or "".
 *   kill / stop          → remember the intent; clear the site's alert (stopped on purpose)
 *   oom                  → the next exit of that container is out of memory
 *   die, exitCode != 0   → an alert, unless a kill or stop came just before
 */
export function crashTracker({ domains, load, save, now = () => Date.now() }) {
	const intent = new Map();
	const oom = new Set();

	return function feed(event) {
		if (event?.Type !== "container") return "";
		const action = String(event.Action || event.status || "").split(":")[0];
		const attrs = event.Actor?.Attributes || {};
		const name = String(attrs.name || "");
		const domain = siteForContainer(name, domains());
		if (!domain) return "";
		const at = event.timeNano ? Number(event.timeNano) / 1e6 : event.time ? Number(event.time) * 1000 : now();

		if (action === "kill" || action === "stop") {
			intent.set(name, at);
			const data = load();
			if (data[domain]) {
				delete data[domain];
				save(data);
				return domain;
			}
			return "";
		}
		if (action === "oom") {
			oom.add(name);
			return "";
		}
		if (action !== "die") return "";

		const wasOom = oom.delete(name);
		const stoppedAt = intent.get(name);
		intent.delete(name);
		if (!wasOom && stoppedAt && at - stoppedAt < INTENT_MS) return "";
		const exitCode = Number(attrs.exitCode ?? 0);
		if (!wasOom && exitCode === 0) return "";

		const data = load();
		const previous = data[domain]?.container === name ? data[domain] : null;
		data[domain] = {
			service: String(attrs["com.docker.compose.service"] || name.slice(domain.length + 1) || name),
			container: name,
			exitCode,
			oom: wasOom,
			at: new Date(at).toISOString(),
			count: (previous?.count || 0) + 1,
		};
		save(data);
		return domain;
	};
}

// Starts the watcher once per server process (module copies in dev share globalThis).
// siteDomains() lists the managed sites' domains.
export function ensureCrashWatcher(siteDomains, root = dataDir()) {
	const key = "__dockerEnvCrashWatcher";
	if (globalThis[key]) return;
	globalThis[key] = { started: Date.now() };

	let domainsCache = { at: 0, list: [] };
	const domains = () => {
		if (Date.now() - domainsCache.at > 5000) domainsCache = { at: Date.now(), list: siteDomains() };
		return domainsCache.list;
	};
	const feed = crashTracker({ domains, load: () => readCrashes(root), save: (data) => writeCrashes(data, root) });

	const start = () => {
		const child = spawn(
			"docker",
			[
				"events",
				"--filter",
				"type=container",
				"--filter",
				"event=die",
				"--filter",
				"event=kill",
				"--filter",
				"event=stop",
				"--filter",
				"event=oom",
				"--format",
				"{{json .}}",
			],
			{ env: process.env },
		);
		let buffer = "";
		child.stdout.on("data", (chunk) => {
			buffer += chunk.toString();
			const lines = buffer.split("\n");
			buffer = lines.pop();
			for (const line of lines) {
				if (!line.trim()) continue;
				try {
					feed(JSON.parse(line));
				} catch {
					// skip a line that is not an event
				}
			}
		});
		child.stderr.on("data", () => {});
		child.on("error", () => {});
		// Docker restarted or the CLI went away: try again shortly.
		child.on("close", () => setTimeout(start, 5000).unref?.());
	};
	start();
}
