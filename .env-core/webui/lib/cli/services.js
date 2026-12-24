import { extractJson, runCli } from "./run.js";
import { streamLockedCli } from "./stream.js";
import { isSafeDomain } from "./shared.js";
import { siteRow } from "../siteFiles.js";
import { serviceChange } from "../../app/lib/services.js";

// Extra services per site (site page → Containers). The shell adds or removes the container
// and keeps the choice (sh/project/tools/services/services.sh).

const INFO_TIMEOUT_MS = 30 * 1000;
// The first time, Docker downloads the service's image.
const SET_TIMEOUT_MS = 15 * 60 * 1000;

export async function readSiteServices(domain) {
	if (!isSafeDomain(domain)) return { status: 400, body: { ok: false, error: "Invalid domain" } };
	if (!siteRow(domain)) return { status: 404, body: { ok: false, error: "Unknown project" } };

	const result = await runCli(["services", "info", domain], { timeoutMs: INFO_TIMEOUT_MS });
	const data = extractJson(result.stdout);
	if (result.code !== 0 || !data?.ok) {
		return { status: 500, body: { ok: false, error: data?.error || "Could not read the extra services" } };
	}
	return { status: 200, body: data };
}

export function streamServiceSet(domain, body, signal) {
	if (!isSafeDomain(domain)) return { error: { status: 400, body: { ok: false, error: "Invalid domain" } } };
	const args = serviceChange(body);
	if (!args) return { error: { status: 400, body: { ok: false, error: "Pick a service to turn on or off" } } };
	if (!siteRow(domain)) return { error: { status: 404, body: { ok: false, error: "Unknown project" } } };
	return streamLockedCli(["services", "set", domain, ...args], `domain:${domain}`, signal, {
		domain,
		action: `${args[0]} ${args[1]}`,
		target: domain,
		timeoutMs: SET_TIMEOUT_MS,
	});
}
