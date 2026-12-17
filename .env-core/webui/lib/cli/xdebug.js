import { extractJson, runCli } from "./run.js";
import { streamLockedCli } from "./stream.js";
import { isSafeDomain, locks } from "./shared.js";
import { siteRow } from "../siteFiles.js";
import { XDEBUG_TYPES, xdebugOnInEnv, xdebugSupported } from "../../app/lib/xdebug.js";

export { XDEBUG_TYPES, xdebugOnInEnv, xdebugSupported };

// Xdebug per site (site page → Overview). The shell checks the PHP in the app container,
// writes XDEBUG_MODE in the site's .env and recreates the app container, or adds Xdebug to
// the site's Dockerfile and rebuilds it once (sh/project/tools/xdebug/xdebug.sh).

const INFO_TIMEOUT_MS = 30 * 1000;

export async function readXdebugInfo(domain) {
	if (!isSafeDomain(domain)) return { status: 400, body: { ok: false, error: "Invalid domain" } };
	const row = siteRow(domain);
	if (!row) return { status: 404, body: { ok: false, error: "Unknown project" } };
	if (!xdebugSupported(row.type)) return { status: 200, body: { ok: true, supported: false } };

	const result = await runCli(["xdebug", "info", domain], { timeoutMs: INFO_TIMEOUT_MS });
	const data = extractJson(result.stdout);
	if (result.code !== 0 || !data?.ok) {
		return { status: 500, body: { ok: false, error: data?.error || "Could not read the Xdebug state" } };
	}
	return { status: 200, body: { ...data, busy: locks.has(`domain:${domain}`) || locks.has("bulk") } };
}

export function streamXdebugSet(domain, state, signal) {
	if (!isSafeDomain(domain)) return { error: { status: 400, body: { ok: false, error: "Invalid domain" } } };
	if (state !== "on" && state !== "off") {
		return { error: { status: 400, body: { ok: false, error: "state must be on or off" } } };
	}
	const row = siteRow(domain);
	if (!row) return { error: { status: 404, body: { ok: false, error: "Unknown project" } } };
	if (!xdebugSupported(row.type)) {
		return { error: { status: 400, body: { ok: false, error: "Xdebug is for PHP sites" } } };
	}
	return streamLockedCli(["xdebug", "set", domain, state], `domain:${domain}`, signal, {
		domain,
		action: state === "on" ? "xdebug on" : "xdebug off",
		target: domain,
		// Turning it on the first time builds the image.
		timeoutMs: 20 * 60 * 1000,
	});
}
