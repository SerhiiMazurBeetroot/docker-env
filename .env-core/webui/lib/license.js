// PRO license, the Web UI side of sh/core/license.sh: the same file, the same key, the
// same answers. .env-core/data/license.json is
//   { "payload": "<base64 of the license JSON>", "signature": "<base64 ECDSA P-256 / SHA-256>" }
// and .env-core/license/public.pem checks it (README.md in that folder makes both).
//
// status: none | unconfigured | invalid | expired | active  (the shell also has
// "unverifiable", for a computer without openssl; Node can always check).
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { dataDir, envDir } from "./paths.js";

const MAX_FILE_BYTES = 16 * 1024;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const FEATURE_RE = /^[a-z0-9][a-z0-9_-]*$/;

export function licenseFile() {
	return path.join(/*turbopackIgnore: true*/ dataDir(), "license.json");
}

export function publicKeyFile() {
	return process.env.LICENSE_PUBLIC_KEY || path.join(/*turbopackIgnore: true*/ envDir(), ".env-core", "license", "public.pem");
}

export function readPublicKey() {
	try {
		const text = fs.readFileSync(/*turbopackIgnore: true*/ publicKeyFile(), "utf8");
		return text.includes("BEGIN PUBLIC KEY") ? text : "";
	} catch {
		return "";
	}
}

function today() {
	return new Date().toISOString().slice(0, 10);
}

// What the page may see of a license: no signature, nothing else from the file.
function publicView(payload) {
	return {
		id: payload.id,
		email: typeof payload.email === "string" ? payload.email : "",
		plan: typeof payload.plan === "string" ? payload.plan : "",
		issued: DATE_RE.test(payload.issued || "") ? payload.issued : "",
		expires: DATE_RE.test(payload.expires || "") ? payload.expires : null,
		features: Array.isArray(payload.features) ? payload.features.filter((id) => id === "*" || FEATURE_RE.test(id)) : [],
	};
}

// Checks license text (the file's contents) with the public key.
// { status, license? } — license only when the signature is good.
export function checkLicense(text, publicKey, now = today()) {
	if (!publicKey) return { status: "unconfigured" };
	let file;
	try {
		file = JSON.parse(text);
	} catch {
		return { status: "invalid" };
	}
	if (!file || typeof file.payload !== "string" || typeof file.signature !== "string") return { status: "invalid" };

	const payloadBytes = Buffer.from(file.payload, "base64");
	let good = false;
	try {
		good = crypto.verify("sha256", payloadBytes, publicKey, Buffer.from(file.signature, "base64"));
	} catch {
		good = false;
	}
	if (!good) return { status: "invalid" };

	let payload;
	try {
		payload = JSON.parse(payloadBytes.toString("utf8"));
	} catch {
		return { status: "invalid" };
	}
	if (!payload || typeof payload.id !== "string" || !payload.id) return { status: "invalid" };

	const license = publicView(payload);
	if (license.expires && now > license.expires) return { status: "expired", license };
	return { status: "active", license };
}

export function readLicense(now) {
	let text;
	try {
		text = fs.readFileSync(/*turbopackIgnore: true*/ licenseFile(), "utf8");
	} catch {
		return { status: "none" };
	}
	return checkLicense(text, readPublicKey(), now);
}

export function licenseActive(state = readLicense()) {
	return state.status === "active";
}

// Developer mode needs an active license that lists "dev" by name: "*" does not count, so a
// customer's PRO license never turns it on (sh/core/license.sh: license_allows_dev).
export function licenseAllowsDev(state = readLicense()) {
	return licenseActive(state) && state.license.features.includes("dev");
}

export function licenseHasFeature(id, state = readLicense()) {
	if (!licenseActive(state) || !FEATURE_RE.test(String(id || ""))) return false;
	return state.license.features.includes("*") || state.license.features.includes(id);
}

const REFUSED = {
	unconfigured: "This copy of docker-env has no license key set up, so it can not check licenses.",
	invalid: "This is not a valid docker-env license.",
};

// Saves pasted license text as data/license.json when it is a good, current license.
// { status, body } for the API route.
export function saveLicense(text, now) {
	if (typeof text !== "string" || !text.trim()) return { status: 400, body: { ok: false, error: "Paste the license file's contents" } };
	if (Buffer.byteLength(text) > MAX_FILE_BYTES) return { status: 400, body: { ok: false, error: "This is not a valid docker-env license." } };

	const state = checkLicense(text.trim(), readPublicKey(), now);
	if (state.status === "expired") {
		return { status: 400, body: { ok: false, error: `This license expired on ${state.license.expires}.` } };
	}
	if (state.status !== "active") return { status: 400, body: { ok: false, error: REFUSED[state.status] || REFUSED.invalid } };

	const file = licenseFile();
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const tmp = `${file}.tmp.${process.pid}`;
	fs.writeFileSync(tmp, `${text.trim()}\n`, { mode: 0o600 });
	fs.renameSync(tmp, file);
	return { status: 200, body: { ok: true, ...state } };
}

export function removeLicense() {
	fs.rmSync(/*turbopackIgnore: true*/ licenseFile(), { force: true });
	return { status: 200, body: { ok: true, status: "none" } };
}
