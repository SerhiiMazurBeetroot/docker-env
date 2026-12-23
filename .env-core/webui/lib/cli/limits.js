import { extractJson, runCli } from "./run.js";
import { streamLockedCli } from "./stream.js";
import { isSafeDomain } from "./shared.js";
import { siteRow } from "../siteFiles.js";
import { limitChanges } from "../../app/lib/limits.js";

// CPU and memory limits per site (site page → Settings). The shell checks them against what
// Docker has, saves them and makes the site's containers again (sh/project/tools/limits/limits.sh).

const INFO_TIMEOUT_MS = 30 * 1000;

export async function readSiteLimits(domain) {
	if (!isSafeDomain(domain)) return { status: 400, body: { ok: false, error: "Invalid domain" } };
	if (!siteRow(domain)) return { status: 404, body: { ok: false, error: "Unknown project" } };

	const result = await runCli(["limits", "info", domain], { timeoutMs: INFO_TIMEOUT_MS });
	const data = extractJson(result.stdout);
	if (result.code !== 0 || !data?.ok) {
		return { status: 500, body: { ok: false, error: data?.error || "Could not read the limits" } };
	}
	return { status: 200, body: data };
}

export function streamLimitsSet(domain, body, signal) {
	if (!isSafeDomain(domain)) return { error: { status: 400, body: { ok: false, error: "Invalid domain" } } };
	const args = limitChanges(body);
	if (!args) return { error: { status: 400, body: { ok: false, error: "Pick a CPU or a memory limit" } } };
	if (!siteRow(domain)) return { error: { status: 404, body: { ok: false, error: "Unknown project" } } };
	return streamLockedCli(["limits", "set", domain, ...args], `domain:${domain}`, signal, {
		domain,
		action: "limits",
		target: domain,
	});
}
