// Share links (site page → Share). The shell opens and closes the tunnel
// (sh/system/webui/webui_share.sh); this file reads the setting and each site's link
// from disk, and turns the feature on or off.
//   data/share.json            {"enabled": true}; off when missing
//   data/shares/<domain>.json  {"url", "started", "upstream"} while a site is shared
import fs from "fs";
import path from "path";
import { isTunnelUrl } from "../app/lib/share.js";

function dataDir() {
	const envDir = process.env.ENV_DIR || process.env.DOCKER_ENV_DIR || path.resolve(process.cwd(), "../..");
	return path.join(/*turbopackIgnore: true*/ envDir, ".env-core", "data");
}

export function shareSettingsFile(root = dataDir()) {
	return path.join(root, "share.json");
}

export function shareStateFile(domain, root = dataDir()) {
	return path.join(root, "shares", `${domain}.json`);
}

export function shareEnabled(root = dataDir()) {
	try {
		return JSON.parse(fs.readFileSync(shareSettingsFile(root), "utf8"))?.enabled === true;
	} catch {
		return false;
	}
}

export function setShareEnabled(enabled, root = dataDir()) {
	const file = shareSettingsFile(root);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const tmp = `${file}.tmp.${process.pid}`;
	fs.writeFileSync(tmp, `${JSON.stringify({ enabled: Boolean(enabled) }, null, 2)}\n`, { mode: 0o600 });
	fs.renameSync(tmp, file);
	return { enabled: shareEnabled(root) };
}

// The site's link, or null. Only while its tunnel container runs: a file left behind by a
// tunnel that died (Docker restarted, the machine slept) does not count.
export function shareFor(domain, psRows, root = dataDir()) {
	const container = `${domain}-share`;
	const running = (psRows || []).some((row) => {
		const name = String(row.Names || row.Name || "").replace(/^\//, "");
		return name === container && String(row.State || "").toLowerCase() === "running";
	});
	if (!running) return null;
	try {
		const state = JSON.parse(fs.readFileSync(shareStateFile(domain, root), "utf8"));
		const url = String(state?.url || "");
		if (!isTunnelUrl(url)) return null;
		return { url, started: String(state.started || "") };
	} catch {
		return null;
	}
}
