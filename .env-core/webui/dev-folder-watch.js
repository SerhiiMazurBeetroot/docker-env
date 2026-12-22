// Develop image only (next dev in Docker, source bind-mounted from the host).
//
// Turbopack never starts watching a folder created after the dev server started: on
// Docker Desktop's file sharing the new folder's events don't arrive, so a new route
// (app/api/x/route.js) or component folder answers 404 or "Module not found" until a
// restart. Edits to existing files and new files in existing folders are fine.
//
// Turbopack's own polling (watchOptions.pollIntervalMs) is no answer: it also sees its
// build output in .next/dev and recompiles in a loop, reloading every open page.
//
// So: list the folders under app, lib, public and pro every 2 s (folders only; what the
// server builds from, so test output or a new docs folder does not count) and, when a new one appears, touch next.config.js. Next restarts its dev server
// on that, in well under a second, and the new watchers include the new folder.
const fs = require("fs");
const path = require("path");

const ROOTS = ["app", "lib", "public", "pro"];
const SKIP = new Set(["node_modules", ".next", ".git"]);
const INTERVAL_MS = 2000;

function folders(root) {
	const found = new Set();
	const walk = (dir) => {
		let entries;
		try {
			entries = fs.readdirSync(dir, { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			if (!entry.isDirectory() || SKIP.has(entry.name)) continue;
			const full = path.join(dir, entry.name);
			found.add(full);
			walk(full);
		}
	};
	for (const top of ROOTS) {
		const dir = path.join(root, top);
		if (!fs.existsSync(dir)) continue;
		found.add(dir);
		walk(dir);
	}
	return found;
}

// Returns the folders in `now` that are not in `before`.
function added(before, now) {
	return [...now].filter((dir) => !before.has(dir));
}

function startFolderWatch(root, configFile) {
	// next.config.js runs again on every restart, and in more than one process: one
	// watcher per process is enough, and a restart's own touch must not loop.
	const key = "__dockerEnvDevFolderWatch";
	if (globalThis[key]) return;
	globalThis[key] = true;

	let known = folders(root);
	const timer = setInterval(() => {
		const now = folders(root);
		const fresh = added(known, now);
		known = now;
		if (!fresh.length) return;
		const names = fresh.map((dir) => path.relative(root, dir)).join(", ");
		const time = new Date();
		try {
			// Another process's watcher may have just done it.
			if (time - fs.statSync(configFile).mtimeMs < 5000) return;
			console.log(`  New folder (${names}): restarting the dev server so it is watched.`);
			fs.utimesSync(configFile, time, time);
		} catch {
			// a manual restart still works
		}
	}, INTERVAL_MS);
	timer.unref?.();
}

module.exports = { folders, added, startFolderWatch };
