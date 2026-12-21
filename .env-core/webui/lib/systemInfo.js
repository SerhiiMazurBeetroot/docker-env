// The System page's Docker and docker-env storage cards (GET /api/system/info).
// Read only: nothing here changes Docker or a file.
import fs from "fs";
import path from "path";
import { dockerDiskUse } from "../app/lib/system.js";
import { dockerCapture, parseJsonLines } from "./docker.js";
import { dataDir, envDir } from "./paths.js";
import { readInstanceSites } from "./listSnapshot.js";

// `docker system df` walks every image and volume: ask at most once a minute.
const DOCKER_TTL_MS = 60 * 1000;
let dockerCache = { at: 0, value: null, pending: null };

function firstJson(text) {
	return parseJsonLines(text)[0] || null;
}

export async function readDockerOverview() {
	const [info, version, df] = await Promise.all([
		dockerCapture(["info", "--format", "{{json .}}"], 8000),
		dockerCapture(["version", "--format", "{{.Server.Platform.Name}}"], 8000),
		dockerCapture(["system", "df", "--format", "{{json .}}"], 20000),
	]);
	const data = firstJson(info.stdout);
	if (!data) return { ok: false, error: "Docker did not answer docker info." };
	return {
		ok: true,
		engine: String(data.ServerVersion || ""),
		platform: String(version.stdout || "").trim(),
		os: String(data.OperatingSystem || ""),
		cpus: Number(data.NCPU) || 0,
		memory: Number(data.MemTotal) || 0,
		containers: Number(data.Containers) || 0,
		running: Number(data.ContainersRunning) || 0,
		disk: df.code === 0 ? dockerDiskUse(parseJsonLines(df.stdout)) : null,
	};
}

export function dockerOverview(now = Date.now()) {
	if (dockerCache.value && now - dockerCache.at < DOCKER_TTL_MS) return Promise.resolve(dockerCache.value);
	if (!dockerCache.pending) {
		dockerCache.pending = readDockerOverview()
			.catch((error) => ({ ok: false, error: error.message || "Could not read Docker" }))
			.then((value) => {
				dockerCache = { at: Date.now(), value, pending: null };
				return value;
			});
	}
	return dockerCache.pending;
}

// Bytes and files under dir, links not followed.
export function folderUsage(dir) {
	let bytes = 0;
	let files = 0;
	const stack = [dir];
	while (stack.length) {
		const current = stack.pop();
		let entries = [];
		try {
			entries = fs.readdirSync(current, { withFileTypes: true });
		} catch {
			continue;
		}
		for (const entry of entries) {
			const full = path.join(current, entry.name);
			if (entry.isDirectory()) stack.push(full);
			else if (entry.isFile()) {
				try {
					bytes += fs.statSync(full).size;
					files += 1;
				} catch {
					// gone meanwhile
				}
			}
		}
	}
	return { bytes, files };
}

// A folder with one subfolder per site (backups/, snapshots/): its total, how many sites
// have something in it, and the biggest one. With `known` (the site list's names), also
// `deleted`: the part that belongs to sites no longer in the list (Clear backups).
export function perSiteUsage(dir, known = null) {
	let entries = [];
	try {
		entries = fs.readdirSync(dir, { withFileTypes: true });
	} catch {
		return { bytes: 0, files: 0, sites: 0, largest: null, ...(known ? { deleted: { bytes: 0, files: 0, sites: 0 } } : {}) };
	}
	let bytes = 0;
	let files = 0;
	let sites = 0;
	let largest = null;
	const deleted = { bytes: 0, files: 0, sites: 0 };
	for (const entry of entries) {
		if (!entry.isDirectory()) continue;
		const usage = folderUsage(path.join(dir, entry.name));
		if (!usage.files) continue;
		bytes += usage.bytes;
		files += usage.files;
		sites += 1;
		if (!largest || usage.bytes > largest.bytes) largest = { domain: entry.name, bytes: usage.bytes };
		if (known && !known.has(entry.name)) {
			deleted.bytes += usage.bytes;
			deleted.files += usage.files;
			deleted.sites += 1;
		}
	}
	return { bytes, files, sites, largest, ...(known ? { deleted } : {}) };
}

export function storageOverview(root = dataDir(), env = envDir(), known = new Set(readInstanceSites().map((row) => row.domain))) {
	const backups = perSiteUsage(path.join(root, "backups"), known);
	const snapshots = perSiteUsage(path.join(root, "snapshots"));
	const exports = folderUsage(path.join(root, "exports"));
	const logs = folderUsage(path.join(env, ".env-core", "system", "nginx", "logs"));
	return {
		ok: true,
		data: folderUsage(root).bytes,
		items: [
			{ id: "backups", label: "Backups", ...backups, tab: "database" },
			{ id: "snapshots", label: "Snapshots", ...snapshots, tab: "snapshots" },
			{ id: "exports", label: "Exports", ...exports, sites: 0, largest: null },
			{ id: "logs", label: "Nginx logs", ...logs, sites: 0, largest: null },
		],
	};
}
