import { streamLockedCli } from "./stream.js";
import { isSafeDomain } from "./shared.js";
import { cleanCloneName } from "../../app/lib/clone.js";

export { CLONE_TYPES, cleanCloneName } from "../../app/lib/clone.js";

export function streamCloneSite(domain, newName, signal) {
	if (!isSafeDomain(domain)) return { error: { status: 400, body: { ok: false, error: "Invalid domain" } } };
	const name = cleanCloneName(newName);
	if (!name) return { error: { status: 400, body: { ok: false, error: "Use letters, digits and dashes for the new name" } } };
	if (name === domain) return { error: { status: 400, body: { ok: false, error: "Pick a new name for the clone" } } };
	// Locks the source: its database is backed up and its files are read while this runs.
	return streamLockedCli(["clone", domain, name], `domain:${domain}`, signal, {
		domain,
		action: "clone",
		target: name,
		// A backup, a full create, a copy and a restore: allow a slow machine.
		timeoutMs: 30 * 60 * 1000,
	});
}
