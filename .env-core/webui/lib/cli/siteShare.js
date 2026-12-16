import { streamLockedCli } from "./stream.js";
import { isSafeDomain } from "./shared.js";
import { SHARE_ACTIONS } from "../../app/lib/share.js";
import { shareEnabled } from "../share.js";
import { siteRow } from "../siteFiles.js";

// Share links (site page → Share): start or stop a site's public address. The shell does
// the work (sh/system/webui/webui_share.sh).

const LABELS = { start: "share", stop: "stop sharing" };

export function streamShareAction(domain, action, signal) {
	if (!SHARE_ACTIONS.has(action)) return { error: { status: 404, body: { ok: false, error: "Not found" } } };
	if (!isSafeDomain(domain)) return { error: { status: 400, body: { ok: false, error: "Invalid domain" } } };
	if (!siteRow(domain)) return { error: { status: 404, body: { ok: false, error: "Unknown project" } } };
	// Stop always works, so a link can be closed after the setting is turned off.
	if (action === "start" && !shareEnabled()) {
		return { error: { status: 403, body: { ok: false, error: "Share links are off. Turn them on in Settings → Share links." } } };
	}
	return streamLockedCli(["share", action, domain], `domain:${domain}`, signal, {
		domain,
		action: LABELS[action],
		target: domain,
		// Pulling the tunnel image the first time, then waiting for Cloudflare's address.
		timeoutMs: 5 * 60 * 1000,
	});
}
