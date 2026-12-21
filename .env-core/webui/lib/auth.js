import fs from "fs";
import path from "path";
import crypto from "crypto";
import { dataDir, envDir } from "./paths.js";

// The browser holds a random session id, never the token itself: signing out deletes
// the session here, so a copied cookie stops working at once. The old cookie, which
// held the token, is no longer read; login and logout clear it.
export const WEBUI_AUTH_COOKIE = "docker_env_webui_session";
export const LEGACY_AUTH_COOKIE = "docker_env_webui_token";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
const MAX_SESSIONS = 100;

function settingsFilePath() {
	return path.join(envDir(), ".env-core/data/settings.log");
}

function sessionsFilePath() {
	return path.join(dataDir(), "webui-sessions.json");
}

export function readExpectedToken() {
	const fromEnv = String(process.env.WEBUI_TOKEN || "").trim();
	if (fromEnv) {
		return fromEnv;
	}

	try {
		const text = fs.readFileSync(settingsFilePath(), "utf8");
		const line = text.split(/\r?\n/).find((row) => row.startsWith("WEBUI_TOKEN="));
		if (!line) {
			return "";
		}
		let value = line.slice("WEBUI_TOKEN=".length).trim();
		if ((value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"'))) {
			value = value.slice(1, -1);
		}
		return value;
	} catch (err) {
		return "";
	}
}

export function isAuthConfigured() {
	return readExpectedToken().length > 0;
}

export function tokenMatches(got, expected) {
	if (!got || !expected) {
		return false;
	}

	try {
		const a = Buffer.from(String(got));
		const b = Buffer.from(String(expected));
		if (a.length !== b.length) {
			return false;
		}
		return crypto.timingSafeEqual(a, b);
	} catch (err) {
		return false;
	}
}

// The Bearer header: for scripts and the e2e tests. A browser never adds it on its own.
export function bearerFromRequest(request) {
	const header = request.headers.get("authorization") || "";
	return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
}

export function sessionFromRequest(request) {
	const cookieHeader = request.headers.get("cookie") || "";
	for (const part of cookieHeader.split(";")) {
		const trimmed = part.trim();
		if (trimmed.startsWith(`${WEBUI_AUTH_COOKIE}=`)) {
			try {
				return decodeURIComponent(trimmed.slice(WEBUI_AUTH_COOKIE.length + 1));
			} catch (err) {
				return "";
			}
		}
	}
	return "";
}

function sha256(value) {
	return crypto.createHash("sha256").update(String(value)).digest("hex");
}

// webui-sessions.json keeps only hashes: of each session id, and of the token it was
// opened with, so a new WEBUI_TOKEN ends every session made with the old one.
function readSessions() {
	try {
		const data = JSON.parse(fs.readFileSync(sessionsFilePath(), "utf8"));
		return Array.isArray(data.sessions) ? data.sessions : [];
	} catch (err) {
		return [];
	}
}

function writeSessions(sessions) {
	const file = sessionsFilePath();
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const partial = `${file}.${process.pid}.tmp`;
	fs.writeFileSync(partial, `${JSON.stringify({ sessions }, null, "\t")}\n`, { mode: 0o600 });
	fs.renameSync(partial, file);
}

function liveSessions(sessions, tokenHash, now) {
	return sessions.filter((row) => row && row.key === tokenHash && Number(row.expires) > now);
}

// Opens a session for a token that was already checked; returns the id for the cookie.
export function createSession(token, now = Date.now()) {
	const tokenHash = sha256(token);
	const id = crypto.randomBytes(32).toString("base64url");
	const kept = liveSessions(readSessions(), tokenHash, now).slice(-(MAX_SESSIONS - 1));
	kept.push({ id: sha256(id), key: tokenHash, created: now, expires: now + SESSION_MAX_AGE_SECONDS * 1000 });
	writeSessions(kept);
	return id;
}

export function deleteSession(id) {
	if (!id) return;
	const hash = sha256(id);
	const sessions = readSessions();
	const kept = sessions.filter((row) => row && row.id !== hash);
	if (kept.length !== sessions.length) writeSessions(kept);
}

export function sessionIsValid(id, expected, now = Date.now()) {
	if (!id || !expected) return false;
	const hash = sha256(id);
	return liveSessions(readSessions(), sha256(expected), now).some((row) => tokenMatches(row.id, hash));
}

// Fails closed: with no WEBUI_TOKEN nobody is let in. The container can drive
// Docker through the mounted socket, so an open dashboard is root on the host.
// A Bearer header is checked alone: a wrong one is refused even with a good cookie.
export function isAuthorizedRequest(request) {
	const expected = readExpectedToken();
	if (!expected) {
		return false;
	}
	if ((request.headers.get("authorization") || "").toLowerCase().startsWith("bearer ")) {
		return tokenMatches(bearerFromRequest(request), expected);
	}
	return sessionIsValid(sessionFromRequest(request), expected);
}

export const AUTH_NOT_CONFIGURED_ERROR =
	"Web UI auth is not configured. Run System → Web UI → Show sign-in token in the CLI, then restart the Web UI.";

export function unauthorizedJson() {
	return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
}

export function notConfiguredJson() {
	return Response.json({ ok: false, error: AUTH_NOT_CONFIGURED_ERROR }, { status: 503 });
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
// The body types an HTML form can send without a CORS preflight.
const FORM_CONTENT_TYPES = new Set(["text/plain", "application/x-www-form-urlencoded", "multipart/form-data"]);

function hasBearerHeader(request) {
	return bearerFromRequest(request) !== "";
}

// The sign-in cookie is SameSite=Lax, and to a browser every port of one host is the
// same site: a page on 127.0.0.1:7007 (or any local dev server) posting here gets the
// user's cookie attached. So an API write must come from the Web UI's own origin and
// not as a form body. Scripts that send a Bearer header are not checked: a browser
// never adds that header to a request another page makes.
export function isCrossSiteWrite(request) {
	if (SAFE_METHODS.has(String(request.method || "GET").toUpperCase())) return false;
	if (hasBearerHeader(request)) return false;

	const fetchSite = request.headers.get("sec-fetch-site");
	if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return true;

	const origin = request.headers.get("origin");
	if (origin) {
		let originHost = "";
		try {
			originHost = new URL(origin).host;
		} catch (err) {
			return true;
		}
		if (!originHost || originHost !== (request.headers.get("host") || "")) return true;
	}

	const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
	return FORM_CONTENT_TYPES.has(type);
}

export function crossSiteJson() {
	return Response.json({ ok: false, error: "Refused: the request did not come from the Web UI" }, { status: 403 });
}

// For routes the proxy skips (large uploads): the same checks the proxy makes.
export function authErrorResponse(request) {
	if (isCrossSiteWrite(request)) return crossSiteJson();
	if (isAuthorizedRequest(request)) return null;
	return isAuthConfigured() ? unauthorizedJson() : notConfiguredJson();
}
