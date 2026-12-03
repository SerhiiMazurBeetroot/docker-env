// docker-env updates (server side): read the status file, run the check at most once
// at a time, and run the update. The work is in sh/system/updates/env_update.sh.
import fs from "fs";
import path from "path";
import { isStale } from "../app/lib/envUpdate.js";
import { stripAnsi } from "../app/lib/logs.js";
import { runCli } from "./cli/run.js";
import { envDir } from "./cli/shared.js";

const CHECK_TIMEOUT_MS = 60 * 1000;
const APPLY_TIMEOUT_MS = 10 * 60 * 1000;

export function envUpdateFile() {
	return process.env.ENV_UPDATE_FILE || path.join(/*turbopackIgnore: true*/ envDir(), ".env-core/data/env-update.json");
}

export function readEnvUpdate() {
	try {
		const data = JSON.parse(fs.readFileSync(envUpdateFile(), "utf8"));
		return data && typeof data === "object" ? data : null;
	} catch {
		return null;
	}
}

function store() {
	if (!globalThis.__dockerEnvUpdate) globalThis.__dockerEnvUpdate = { check: null, apply: null };
	return globalThis.__dockerEnvUpdate;
}

export function isApplyRunning() {
	return Boolean(store().apply);
}

// One check at a time; callers share the running one.
export function runEnvUpdateCheck() {
	const state = store();
	if (!state.check) {
		state.check = runCli(["update", "status"], { timeoutMs: CHECK_TIMEOUT_MS }).finally(() => {
			state.check = null;
		});
	}
	return state.check;
}

// The cached status, checked again when it is older than a day (or missing).
export async function envUpdateStatus({ force = false } = {}) {
	let data = readEnvUpdate();
	if (force || isStale(data)) {
		await runEnvUpdateCheck();
		data = readEnvUpdate() || data;
	}
	return data;
}

export function parseApplyResult(stdout) {
	const match = String(stdout || "").match(/^ENV_UPDATE_RESULT:(\{.*\})$/m);
	if (!match) return null;
	try {
		return JSON.parse(match[1]);
	} catch {
		return null;
	}
}

export function cleanApplyLog(stdout, stderr) {
	return stripAnsi(`${stdout || ""}\n${stderr || ""}`)
		.replace(/^ENV_UPDATE_RESULT:.*$/m, "")
		.trim();
}

export async function runEnvUpdateApply() {
	const state = store();
	if (state.apply) return { ok: false, busy: true, error: "An update is already running." };
	state.apply = runCli(["update", "apply"], { timeoutMs: APPLY_TIMEOUT_MS });
	try {
		const result = await state.apply;
		const log = cleanApplyLog(result.stdout, result.stderr);
		const outcome = parseApplyResult(result.stdout);
		if (result.code !== 0 || !outcome) {
			const last = log.split("\n").filter(Boolean).pop() || "The update failed.";
			return { ok: false, error: last, log };
		}
		return { ok: true, ...outcome, log };
	} finally {
		state.apply = null;
	}
}
