import { extractJson, runCli } from "./run.js";
import { streamLockedCli } from "./stream.js";
import { isSafeDomain, locks } from "./shared.js";
import { siteRow } from "../siteFiles.js";

// A site's Git repository (site page → Git). The shell finds the repository, reads its
// state and runs fetch, pull and push with the saved GitHub/GitLab token
// (sh/system/webui/webui_git.sh). Status reads no network: ahead/behind are as of the
// last fetch.

export const GIT_ACTIONS = new Set(["fetch", "pull", "push"]);

const STATUS_TIMEOUT_MS = 30 * 1000;
// A first push of a big repository over a slow line.
const ACTION_TIMEOUT_MS = 10 * 60 * 1000;

export async function readGitStatus(domain) {
	if (!isSafeDomain(domain)) return { status: 400, body: { ok: false, error: "Invalid domain" } };
	if (!siteRow(domain)) return { status: 404, body: { ok: false, error: "Unknown project" } };

	const result = await runCli(["git", "status", domain], { timeoutMs: STATUS_TIMEOUT_MS });
	const data = extractJson(result.stdout);
	if (result.code !== 0 || !data?.ok) {
		return { status: 500, body: { ok: false, error: data?.error || "Could not read the Git repository" } };
	}
	return {
		status: 200,
		body: { ...data, busy: locks.has(`domain:${domain}`) || locks.has("bulk") },
	};
}

export function streamGitAction(domain, action, signal) {
	if (!GIT_ACTIONS.has(action)) return { error: { status: 404, body: { ok: false, error: "Not found" } } };
	if (!isSafeDomain(domain)) return { error: { status: 400, body: { ok: false, error: "Invalid domain" } } };

	return streamLockedCli(["git", action, domain], `domain:${domain}`, signal, {
		domain,
		action: `git ${action}`,
		target: domain,
		timeoutMs: ACTION_TIMEOUT_MS,
	});
}
