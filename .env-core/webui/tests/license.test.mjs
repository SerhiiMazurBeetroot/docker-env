import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { makeEnvDir, withEnv } from "./helpers.mjs";
import { checkLicense, licenseAllowsDev, licenseHasFeature, readLicense, removeLicense, saveLicense } from "../lib/license.js";
import { developmentModeRequested, isDevelopmentMode } from "../lib/docs.js";
import { featureEnabled, proEnabled, wipFeatureDenied, wipFeatureMap } from "../lib/features.js";
import { proPluginInfo, proRoute, proState } from "../lib/pro.js";

const keys = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const other = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const PUBLIC = keys.publicKey.export({ type: "spki", format: "pem" });

// A license file as .env-core/license/issue.sh makes it.
function makeLicense(fields = {}, privateKey = keys.privateKey) {
	const payload = Buffer.from(
		JSON.stringify({ v: 1, id: "lic_test", email: "a@example.com", plan: "pro", issued: "2026-01-01", expires: "2999-12-31", features: ["*"], ...fields }),
	);
	const signature = crypto.sign("sha256", payload, privateKey);
	return JSON.stringify({ payload: payload.toString("base64"), signature: signature.toString("base64") });
}

function setup(t, files = {}) {
	const dir = makeEnvDir(t, { ".env-core/license/public.pem": PUBLIC, ...files });
	withEnv(t, { ENV_DIR: dir, DOCKER_ENV_DIR: null, LICENSE_PUBLIC_KEY: null });
	return path.join(dir, ".env-core/data/license.json");
}

test("a license signed with docker-env's key is active; the page sees no signature", () => {
	const state = checkLicense(makeLicense(), PUBLIC);
	assert.equal(state.status, "active");
	assert.deepEqual(state.license, { id: "lic_test", email: "a@example.com", plan: "pro", issued: "2026-01-01", expires: "2999-12-31", features: ["*"] });
});

test("other keys, changed payloads, junk and a missing key are refused", () => {
	assert.equal(checkLicense(makeLicense({}, other.privateKey), PUBLIC).status, "invalid");
	const file = JSON.parse(makeLicense());
	const changed = Buffer.from(file.payload, "base64").toString().replace("pro", "max");
	assert.equal(checkLicense(JSON.stringify({ ...file, payload: Buffer.from(changed).toString("base64") }), PUBLIC).status, "invalid");
	assert.equal(checkLicense("not json", PUBLIC).status, "invalid");
	assert.equal(checkLicense("{}", PUBLIC).status, "invalid");
	assert.equal(checkLicense(makeLicense(), "").status, "unconfigured");
});

test("expiry is the last valid day; null never expires", () => {
	const text = makeLicense({ expires: "2026-06-30" });
	assert.equal(checkLicense(text, PUBLIC, "2026-06-30").status, "active");
	assert.equal(checkLicense(text, PUBLIC, "2026-07-01").status, "expired");
	assert.equal(checkLicense(makeLicense({ expires: null }), PUBLIC, "2999-01-01").license.expires, null);
});

test("features: * or the ids listed, only while active", () => {
	const some = checkLicense(makeLicense({ features: ["share-domains", "BAD ID"] }), PUBLIC);
	assert.deepEqual(some.license.features, ["share-domains"]);
	assert.equal(licenseHasFeature("share-domains", some), true);
	assert.equal(licenseHasFeature("teams", some), false);
	assert.equal(licenseHasFeature("teams", checkLicense(makeLicense(), PUBLIC)), true);
	assert.equal(licenseHasFeature("teams", checkLicense(makeLicense({ expires: "2020-01-01" }), PUBLIC)), false);
});

test("saving: good licenses only, readable by the owner; remove deletes it", (t) => {
	const file = setup(t);
	assert.equal(readLicense().status, "none");
	assert.equal(saveLicense(makeLicense({ expires: "2020-01-01" })).body.error, "This license expired on 2020-01-01.");
	assert.equal(saveLicense(makeLicense({}, other.privateKey)).status, 400);
	assert.equal(saveLicense("").status, 400);
	assert.equal(fs.existsSync(file), false);

	const saved = saveLicense(`  ${makeLicense()}\n`);
	assert.equal(saved.status, 200);
	assert.equal(readLicense().status, "active");
	assert.equal(fs.statSync(file).mode & 0o777, 0o600);

	removeLicense();
	assert.equal(readLicense().status, "none");
});

test("without docker-env's public key no license is accepted", (t) => {
	const dir = makeEnvDir(t);
	withEnv(t, { ENV_DIR: dir, DOCKER_ENV_DIR: null, LICENSE_PUBLIC_KEY: null });
	assert.equal(saveLicense(makeLicense()).status, 400);
});

test("plugin info: installed, and whether it fits this plugin API", () => {
	assert.deepEqual(proPluginInfo(null), { installed: false });
	assert.equal(proPluginInfo({ api: 1, name: "docker-env-pro", version: "1.0.0" }).compatible, true);
	assert.equal(proPluginInfo({ api: 2 }).compatible, false);
	assert.equal(proState(null, { status: "none" }).plugin.installed, false);
});

test("/api/pro runs the plugin only with an active license", async () => {
	const calls = [];
	const plugin = {
		api: 1,
		route: async (request, context) => {
			calls.push(context);
			return Response.json({ ok: true, path: context.path, teams: context.hasFeature("teams") });
		},
	};
	const request = new Request("http://127.0.0.1:7777/api/pro/backups/list");
	const active = checkLicense(makeLicense({ features: ["teams"] }), PUBLIC);

	assert.equal((await proRoute(null, request, ["x"], active)).status, 404);
	assert.equal((await proRoute({ ...plugin, api: 2 }, request, ["x"], active)).status, 409);
	assert.equal((await proRoute(plugin, request, ["x"], { status: "none" })).status, 403);
	const expired = await proRoute(plugin, request, ["x"], checkLicense(makeLicense({ expires: "2020-01-01" }), PUBLIC));
	assert.equal((await expired.json()).error, "Your PRO license has expired");
	assert.equal(calls.length, 0);

	const response = await proRoute(plugin, request, ["backups", "list"], active);
	assert.deepEqual(await response.json(), { ok: true, path: ["backups", "list"], teams: true });

	const failing = await proRoute({ api: 1, route: async () => { throw new Error("boom"); } }, request, [], active);
	assert.equal(failing.status, 500);
});

test("developer mode needs the settings line and a license that lists dev", (t) => {
	const dev = makeLicense({ features: ["dev", "*"] });
	assert.equal(licenseAllowsDev(checkLicense(dev, PUBLIC)), true);
	assert.equal(licenseAllowsDev(checkLicense(makeLicense(), PUBLIC)), false, "* is not a developer license");
	assert.equal(licenseAllowsDev(checkLicense(makeLicense({ features: ["dev"], expires: "2020-01-01" }), PUBLIC)), false, "expired");

	const ids = { ".env-core/sh/core/wip_features.ids": "updates\npro\n" };
	const file = setup(t, { ...ids, ".env-core/data/settings.log": "ENV_MODE=development\n" });
	fs.writeFileSync(file, makeLicense());
	assert.equal(developmentModeRequested(), true);
	assert.equal(isDevelopmentMode(), false, "the settings line alone turns nothing on");
	assert.deepEqual(wipFeatureMap(), { updates: false, pro: false, license: true }, "License stays open to add the developer license");
	assert.equal(wipFeatureDenied("updates").status, 403);
	assert.equal(wipFeatureDenied("license"), null);

	fs.writeFileSync(file, dev);
	assert.equal(isDevelopmentMode(), true);
	assert.deepEqual(wipFeatureMap(), { updates: true, pro: true, license: true });
});

test("a developer license without the settings line, and PRO once it is not WIP", (t) => {
	const file = setup(t, { ".env-core/sh/core/wip_features.ids": "updates\npro\n" });
	fs.writeFileSync(file, makeLicense({ features: ["dev"] }));
	assert.equal(isDevelopmentMode(), false);
	assert.deepEqual(wipFeatureMap(), { updates: false, pro: false, license: false });

	fs.writeFileSync(path.join(path.dirname(file), "../sh/core/wip_features.ids"), "updates\n");
	assert.equal(proEnabled(), true, "PRO is for everyone once it is not a WIP feature");
	assert.equal(featureEnabled("license"), true);
	assert.equal(featureEnabled("updates"), false);
});
