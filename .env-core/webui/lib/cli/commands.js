import { extractJson, runCli } from "./run.js";
import { streamLockedCli } from "./stream.js";
import { isSafeDomain } from "./shared.js";
import { siteRow } from "../siteFiles.js";

// The sites' own commands, from "commands" in their .docker-env.yml (⌘K). The shell reads the
// files and runs the lines in the site's containers (sh/project/tools/commands/commands.sh).
// Only a name goes to it: what the name runs is always read from the file.

const LIST_TIMEOUT_MS = 30 * 1000;

export function isSafeCommandName(name) {
	return typeof name === "string" && /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(name);
}

// { ok, sites: { blog: [{ name, run }] } }
export async function readSiteCommands() {
	const result = await runCli(["commands", "list"], { timeoutMs: LIST_TIMEOUT_MS });
	const data = extractJson(result.stdout);
	if (result.code !== 0 || !data?.ok) {
		return { status: 500, body: { ok: false, error: "Could not read the sites' commands" } };
	}
	return { status: 200, body: data };
}

export function streamSiteCommand(domain, name, signal) {
	if (!isSafeDomain(domain)) return { error: { status: 400, body: { ok: false, error: "Invalid domain" } } };
	if (!isSafeCommandName(name)) return { error: { status: 400, body: { ok: false, error: "Invalid command name" } } };
	if (!siteRow(domain)) return { error: { status: 404, body: { ok: false, error: "Unknown project" } } };
	return streamLockedCli(["commands", "run", domain, name], `domain:${domain}`, signal, {
		domain,
		action: `run ${name}`,
		target: domain,
		// A test suite or a build takes its time.
		timeoutMs: 30 * 60 * 1000,
	});
}
