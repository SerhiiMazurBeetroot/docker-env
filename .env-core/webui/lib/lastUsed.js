// When each site was last used: started, stopped, or seen running. Kept as one empty
// file per site whose modified time is the answer:
//   data/last-used/<domain>
// The shell touches it whenever compose starts or stops the site
// (sh/project/docker/docker_helpers.sh: site_mark_used), from the terminal or the Web
// UI. The Web UI refreshes it while it sees the site running, so a machine shut down
// without stopping its sites still leaves a recent time.
//
// A site with no file yet (made before docker-env kept this) gets a one-time estimate:
// the newest change among the site folder and the files and folders right inside it.
// The file then holds the word "estimate" until the site is next started or stopped.
import fs from "fs";
import path from "path";

// While a site runs, its time is moved forward at most this often.
export const RUNNING_REFRESH_MS = 10 * 60 * 1000;

function envDir() {
	return process.env.ENV_DIR || process.env.DOCKER_ENV_DIR || path.resolve(process.cwd(), "../..");
}

export function lastUsedDir(root = path.join(/*turbopackIgnore: true*/ envDir(), ".env-core", "data")) {
	return path.join(root, "last-used");
}

function safeName(domain) {
	return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(String(domain || "")) && !String(domain).includes("..");
}

// Newest modified time among the folder and its direct children, or 0.
export function folderEstimate(folder) {
	let newest = 0;
	try {
		newest = fs.statSync(folder).mtimeMs;
		for (const name of fs.readdirSync(folder)) {
			try {
				newest = Math.max(newest, fs.lstatSync(path.join(folder, name)).mtimeMs);
			} catch {
				// gone while reading
			}
		}
	} catch {
		return 0;
	}
	return newest;
}

/*
 * { at: ISO time or "", estimate: bool } for one site, updating its file as described
 * above. siteFolder: the site's files (for the estimate). `running`: seen running now.
 */
export function siteLastUsed({ domain, running, siteFolder }, { dir = lastUsedDir(), now = Date.now() } = {}) {
	if (!safeName(domain)) return { at: "", estimate: false };
	const file = path.join(dir, domain);
	let stat = null;
	try {
		stat = fs.statSync(file);
	} catch {
		stat = null;
	}
	try {
		if (running && (!stat || now - stat.mtimeMs > RUNNING_REFRESH_MS)) {
			fs.mkdirSync(dir, { recursive: true });
			fs.writeFileSync(file, "");
			return { at: new Date(now).toISOString(), estimate: false };
		}
		if (!stat) {
			const guess = siteFolder ? folderEstimate(siteFolder) : 0;
			if (!guess) return { at: "", estimate: false };
			fs.mkdirSync(dir, { recursive: true });
			fs.writeFileSync(file, "estimate");
			const when = new Date(Math.min(guess, now));
			fs.utimesSync(file, when, when);
			return { at: when.toISOString(), estimate: true };
		}
	} catch {
		// read-only data folder: show what there is
	}
	if (!stat) return { at: "", estimate: false };
	return { at: new Date(stat.mtimeMs).toISOString(), estimate: stat.size > 0 };
}
