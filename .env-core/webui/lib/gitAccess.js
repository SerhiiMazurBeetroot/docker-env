// GitHub and GitLab tokens for the site page's Git tab (Settings → Git accounts). They live
// in .env-core/data/settings.log as TOKEN_GITHUB and TOKEN_GITLAB, where the terminal's
// Git menu (site menu → More → Git → Repo access) saves them too, and the shell reads them
// (sh/system/webui/webui_git.sh). A token is written here and never sent back to the page:
// the page learns only whether one is saved and its last four characters.
import fs from "fs";
import path from "path";
import { dataDir } from "./paths.js";

export const GIT_PROVIDERS = {
	github: { key: "TOKEN_GITHUB", label: "GitHub" },
	gitlab: { key: "TOKEN_GITLAB", label: "GitLab" },
};

// Tokens of both are letters, digits, _ - and . (ghp_…, github_pat_…, glpat-…). One
// line and no spaces, so settings.log keeps one KEY=value per line.
const TOKEN_RE = /^[A-Za-z0-9_.-]{10,255}$/;
const CHECK_TIMEOUT_MS = 10 * 1000;

export function isSafeGitToken(token) {
	return typeof token === "string" && TOKEN_RE.test(token);
}

function settingsFile() {
	return path.join(/*turbopackIgnore: true*/ dataDir(), "settings.log");
}

function readLines() {
	try {
		return fs.readFileSync(/*turbopackIgnore: true*/ settingsFile(), "utf8").split(/\r?\n/);
	} catch {
		return [];
	}
}

// The value as the shell's settings_get reads it: first line wins, up to the first space.
export function readSetting(key, lines = readLines()) {
	const line = lines.find((row) => row.startsWith(`${key}=`));
	if (!line) return "";
	return line.slice(key.length + 1).trim().split(/\s/)[0] || "";
}

// Sets KEY (value "" removes it) and keeps every other line as it was. Written to a
// temporary file and renamed, readable by the owner only, as the shell keeps it.
export function writeSetting(key, value) {
	const file = settingsFile();
	const lines = readLines();
	while (lines.length && lines[lines.length - 1] === "") lines.pop();
	const at = lines.findIndex((row) => row.startsWith(`${key}=`));
	const kept = lines.filter((row) => !row.startsWith(`${key}=`));
	if (value) kept.splice(at >= 0 ? at : kept.length, 0, `${key}=${value}`);
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const tmp = `${file}.tmp.${process.pid}`;
	fs.writeFileSync(tmp, kept.length ? `${kept.join("\n")}\n` : "", { mode: 0o600 });
	fs.renameSync(tmp, file);
}

export function gitAccessView() {
	const lines = readLines();
	const view = {};
	for (const [id, provider] of Object.entries(GIT_PROVIDERS)) {
		const token = readSetting(provider.key, lines);
		view[id] = { saved: Boolean(token), ending: token.length >= 12 ? token.slice(-4) : "" };
	}
	return view;
}

// Asks GitHub or GitLab who the token belongs to.
// { ok: true, login } | { ok: false, error } when refused | { ok: null } when not reachable.
export async function checkGitToken(id, token, fetchImpl = fetch) {
	const request =
		id === "github"
			? {
					url: "https://api.github.com/user",
					headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "docker-env-webui" },
				}
			: { url: "https://gitlab.com/api/v4/user", headers: { "PRIVATE-TOKEN": token } };
	let response;
	try {
		response = await fetchImpl(request.url, { headers: request.headers, signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
	} catch {
		return { ok: null };
	}
	if (response.status === 401 || response.status === 403) {
		return { ok: false, error: `${GIT_PROVIDERS[id].label} did not accept this token (${response.status}). Check it and its expiry date.` };
	}
	if (!response.ok) return { ok: null };
	const body = await response.json().catch(() => ({}));
	return { ok: true, login: String(body?.login || body?.username || "") };
}

export async function saveGitToken(id, token, fetchImpl = fetch) {
	const provider = GIT_PROVIDERS[id];
	if (!provider) return { status: 400, body: { ok: false, error: "Unknown provider" } };
	const value = typeof token === "string" ? token.trim() : "";
	if (!isSafeGitToken(value)) {
		return { status: 400, body: { ok: false, error: "That does not look like a token: paste it as one line, without spaces." } };
	}
	const check = await checkGitToken(id, value, fetchImpl);
	if (check.ok === false) return { status: 400, body: { ok: false, error: check.error } };
	try {
		writeSetting(provider.key, value);
	} catch {
		return { status: 500, body: { ok: false, error: "Could not save the token" } };
	}
	return {
		status: 200,
		body: {
			ok: true,
			access: gitAccessView(),
			login: check.login || "",
			warning: check.ok === null ? `Saved, but ${provider.label} could not be reached to check it.` : "",
		},
	};
}

export function clearGitToken(id) {
	const provider = GIT_PROVIDERS[id];
	if (!provider) return { status: 400, body: { ok: false, error: "Unknown provider" } };
	try {
		writeSetting(provider.key, "");
	} catch {
		return { status: 500, body: { ok: false, error: "Could not remove the token" } };
	}
	return { status: 200, body: { ok: true, access: gitAccessView() } };
}
