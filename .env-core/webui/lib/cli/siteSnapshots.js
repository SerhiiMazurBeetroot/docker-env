import fs from "fs";
import path from "path";
import { streamLockedCli } from "./stream.js";
import { instancesDir, isSafeDomain, locks } from "./shared.js";
import { SNAPSHOT_TYPES, cleanSnapshotName, isSafeSnapshotId } from "../../app/lib/snapshots.js";
import { siteDatabaseRunning, siteRow } from "../siteFiles.js";

// Site snapshots (site page → Snapshots). The shell makes, restores and deletes them
// (sh/system/webui/webui_snapshots.sh); the list is read straight from disk, so the tab
// opens at once.

export const SNAPSHOT_ACTIONS = new Set(["create", "restore", "delete"]);

export function snapshotsDir(domain, root = instancesDir()) {
	return path.join(root, "snapshots", domain);
}

// Complete snapshots of a site, newest first. A folder still being written (.tmp-*) or
// without its details is left out.
export function listSnapshots(domain, root = instancesDir()) {
	const dir = snapshotsDir(domain, root);
	let entries = [];
	try {
		entries = fs.readdirSync(dir, { withFileTypes: true });
	} catch {
		return [];
	}
	const list = [];
	for (const entry of entries) {
		if (!entry.isDirectory() || !isSafeSnapshotId(entry.name)) continue;
		try {
			const meta = JSON.parse(fs.readFileSync(path.join(dir, entry.name, "snapshot.json"), "utf8"));
			list.push({
				id: entry.name,
				name: String(meta.name || ""),
				created: String(meta.created || ""),
				type: String(meta.type || ""),
				domainFull: String(meta.domainFull || ""),
				files: String(meta.files || ""),
				database: String(meta.database || ""),
				versions: meta.versions && typeof meta.versions === "object" ? meta.versions : {},
				auto: !!meta.auto,
				size: Number(meta.size) || 0,
			});
		} catch {
			// being written or damaged
		}
	}
	return list.sort((a, b) => b.id.localeCompare(a.id));
}

export function readSnapshots(domain) {
	if (!isSafeDomain(domain)) return { status: 400, body: { ok: false, error: "Invalid domain" } };
	const row = siteRow(domain);
	if (!row) return { status: 404, body: { ok: false, error: "Unknown project" } };
	const snapshots = listSnapshots(domain);
	return {
		status: 200,
		body: {
			ok: true,
			supported: SNAPSHOT_TYPES.has(row.type),
			type: row.type || "",
			dbType: row.dbType || "",
			dbRunning: row.dbType ? siteDatabaseRunning(domain) : true,
			snapshots,
			total: snapshots.reduce((sum, item) => sum + item.size, 0),
			busy: locks.has(`domain:${domain}`) || locks.has("bulk"),
		},
	};
}

const LABELS = { create: "snapshot", restore: "restore snapshot", delete: "delete snapshot" };

export function streamSnapshotAction(domain, action, body, signal) {
	if (!SNAPSHOT_ACTIONS.has(action)) return { error: { status: 404, body: { ok: false, error: "Not found" } } };
	if (!isSafeDomain(domain)) return { error: { status: 400, body: { ok: false, error: "Invalid domain" } } };

	const args = ["snapshot", action, domain];
	if (action === "create") {
		args.push(cleanSnapshotName(body?.name));
	} else {
		const id = String(body?.id || "");
		if (!isSafeSnapshotId(id)) return { error: { status: 400, body: { ok: false, error: "Invalid snapshot" } } };
		args.push(id);
		if (action === "restore" && body?.backup === false) args.push("--no-backup");
	}

	return streamLockedCli(args, `domain:${domain}`, signal, {
		domain,
		action: LABELS[action],
		target: domain,
		// A database dump and an archive of the site's files, maybe a rebuild: allow a slow machine.
		timeoutMs: 30 * 60 * 1000,
	});
}
