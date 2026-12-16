import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { decorateList } from "../diagnostics.js";
import { hostsFilePath } from "../hostsFile.js";
import { readInstanceSites, sampleProjectStats } from "../listSnapshot";
import { ensureCrashWatcher } from "../crashes.js";
import { getCachedSnapshot, markSnapshotDirty, rememberSnapshot, snapshotCacheIsStale } from "./cache.js";
import { listProjects, listProjectsLite } from "./list.js";
import { dataDir } from "./shared.js";

function snapshotEquals(a, b) {
	return JSON.stringify(a) === JSON.stringify(b);
}

export function streamProjectSnapshots(signal) {
	const encoder = new TextEncoder();
	let closed = false;
	let lastBody = null;
	let refreshTimer = null;
	let inFlight = false;
	let queued = false;
	let eventsChild = null;
	let watcher = null;
	let sharesWatcher = null;
	let hostsWatch = null;
	let pingTimer = null;
	let statsTimer = null;

	const stream = new ReadableStream({
		start(controller) {
			const sendRaw = (chunk) => {
				if (closed) return;
				controller.enqueue(encoder.encode(chunk));
			};

			const sendSnapshot = (body) => {
				if (closed) return;
				sendRaw(`event: snapshot\ndata: ${JSON.stringify(body)}\n\n`);
			};

			const refresh = async ({ includeLite = false, force = false } = {}) => {
				if (closed) return;
				if (inFlight) {
					queued = true;
					return;
				}
				inFlight = true;
				try {
					if (includeLite && !getCachedSnapshot()) {
						const lite = await listProjectsLite();
						if (!closed && lite.body?.ok) {
							rememberSnapshot(lite.body);
							lastBody = lite.body;
							sendSnapshot(lite.body);
						}
					}
					const result = await listProjects({ force });
					if (result.body?.ok) {
						if (!snapshotEquals(lastBody, result.body)) {
							lastBody = result.body;
							sendSnapshot(result.body);
						}
						sendStats();
					} else if (!lastBody?.ok) {
						sendSnapshot(result.body);
					}
				} catch (error) {
					if (!lastBody?.ok) {
						sendSnapshot({ ok: false, error: error.message || "Could not list projects" });
					}
				} finally {
					inFlight = false;
					if (queued) {
						queued = false;
						refresh({ force: true });
					}
				}
			};

			const scheduleRefresh = () => {
				markSnapshotDirty();
				clearTimeout(refreshTimer);
				refreshTimer = setTimeout(() => refresh({ force: true }), 250);
			};

			const sendStats = async () => {
				if (closed) return;
				try {
					const body = lastBody?.projects ? lastBody : getCachedSnapshot() || {};
					const containers = (body.system || []).filter((item) => item.running).map((item) => item.container);
					const sampled = await sampleProjectStats(body.projects || [], containers);
					if (!closed && sampled?.ok) {
						sendRaw(`event: stats\ndata: ${JSON.stringify(sampled)}\n\n`);
					}
				} catch (err) {
					// keep the list usable without stats
				}
			};

			const cached = getCachedSnapshot();
			if (cached?.ok && !cached.partial) {
				const body = decorateList(cached);
				lastBody = body;
				sendSnapshot(body);
				sendStats();
			}
			if (!cached?.ok || cached.partial) {
				refresh({ includeLite: true, force: true });
			} else if (snapshotCacheIsStale()) {
				refresh({ force: true });
			}

			// Crash alerts are written by one watcher for the whole server; this stream only
			// picks up data/crashes.json through the folder watcher below.
			ensureCrashWatcher(() => readInstanceSites().map((row) => row.domain).filter(Boolean));

			eventsChild = spawn("docker", ["events", "--filter", "type=container", "--format", "{{json .}}"], {
				env: process.env,
			});
			eventsChild.stdout.on("data", scheduleRefresh);
			eventsChild.stderr.on("data", () => {});
			eventsChild.on("error", () => {
				if (!closed) sendRaw(`event: error\ndata: ${JSON.stringify({ error: "docker events unavailable" })}\n\n`);
			});
			eventsChild.on("close", () => {
				if (!closed) scheduleRefresh();
			});

			try {
				const dir = dataDir();
				if (fs.existsSync(dir)) {
					watcher = fs.watch(dir, (_event, filename) => {
						if (!filename || filename === "instances.json" || filename === "instances.log" || filename === "crashes.json") {
							scheduleRefresh();
						}
					});
				}
			} catch (err) {
				// listing still works from docker events
			}

			// Share links: the shell saves a site's public address a few seconds after the
			// tunnel container starts, with no docker event, in data/shares/<domain>.json.
			try {
				const shares = path.join(dataDir(), "shares");
				fs.mkdirSync(shares, { recursive: true });
				sharesWatcher = fs.watch(shares, () => scheduleRefresh());
			} catch {
				// the card shows the link at the next refresh
			}

			// The hosts file changes without any docker event (create writes it after the
			// containers start, or someone edits it by hand). Polling stat works through the
			// single-file bind mount, where fs.watch events do not arrive.
			try {
				const hostsFile = hostsFilePath();
				if (hostsFile) {
					const onHosts = (curr, prev) => {
						if (curr.mtimeMs !== prev.mtimeMs || curr.size !== prev.size) scheduleRefresh();
					};
					fs.watchFile(hostsFile, { interval: 2000, persistent: false }, onHosts);
					hostsWatch = () => fs.unwatchFile(hostsFile, onHosts);
				}
			} catch (err) {
				// the banner still updates on the next docker event
			}

			pingTimer = setInterval(() => {
				sendRaw(": ping\n\n");
			}, 15000);
			statsTimer = setInterval(sendStats, 10000);

			const onAbort = () => {
				closed = true;
				clearTimeout(refreshTimer);
				clearInterval(pingTimer);
				clearInterval(statsTimer);
				eventsChild?.kill("SIGTERM");
				watcher?.close();
				sharesWatcher?.close();
				hostsWatch?.();
				signal?.removeEventListener("abort", onAbort);
				try {
					controller.close();
				} catch (err) {
					// already closed
				}
			};

			if (signal) {
				if (signal.aborted) onAbort();
				else signal.addEventListener("abort", onAbort);
			}
		},
		cancel() {
			closed = true;
			clearTimeout(refreshTimer);
			clearInterval(pingTimer);
			clearInterval(statsTimer);
			eventsChild?.kill("SIGTERM");
			watcher?.close();
			sharesWatcher?.close();
			hostsWatch?.();
		},
	});

	return { stream };
}
