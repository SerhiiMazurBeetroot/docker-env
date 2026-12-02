import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { setTelemetryEnabled, telemetryView } from "../lib/telemetry.js";
import worker, { cleanReport } from "../../telemetry/worker.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docker-env-telemetry-"));
process.env.TELEMETRY_FILE = path.join(dir, "telemetry.json");
process.env.DOCKER_ENV_TELEMETRY_URL = "https://telemetry.example.test/v1/report";

const report = {
	id: "3f2b6c1e-8a4d-4c7e-9b1a-5d6e7f8a9b0c",
	version: "3.0.0",
	source: "cli",
	os: "darwin",
	arch: "arm64",
	sites: { wordpress: 2, nextjs: 1 },
};

test("telemetry is on when nothing is saved", () => {
	fs.rmSync(process.env.TELEMETRY_FILE, { force: true });
	const view = telemetryView();
	assert.equal(view.enabled, true);
	assert.equal(view.sending, true);
	assert.equal(view.lastReport, null);
});

test("turning telemetry off keeps the rest of the shell state", () => {
	fs.writeFileSync(process.env.TELEMETRY_FILE, JSON.stringify({ id: report.id, sent: { cli: "2026-12-01" }, lastReport: report }));
	const view = setTelemetryEnabled(false);
	assert.equal(view.enabled, false);
	assert.equal(view.sending, false);
	const saved = JSON.parse(fs.readFileSync(process.env.TELEMETRY_FILE, "utf8"));
	assert.equal(saved.enabled, false);
	assert.equal(saved.id, report.id);
	assert.equal(view.lastSent.cli, "2026-12-01");
	assert.deepEqual(view.lastReport, report);
	assert.equal(setTelemetryEnabled(true).enabled, true);
});

test("a damaged state file reads as on", () => {
	fs.writeFileSync(process.env.TELEMETRY_FILE, "{not json");
	assert.equal(telemetryView().enabled, true);
});

test("cleanReport accepts a real report", () => {
	assert.deepEqual(cleanReport(report), report);
	assert.deepEqual(cleanReport({ ...report, sites: {} }).sites, {});
});

test("cleanReport refuses anything outside the documented fields", () => {
	assert.equal(cleanReport(null), null);
	assert.equal(cleanReport({ ...report, id: "user@example.com" }), null);
	assert.equal(cleanReport({ ...report, source: "browser" }), null);
	assert.equal(cleanReport({ ...report, version: "x".repeat(40) }), null);
	assert.equal(cleanReport({ ...report, os: "<script>" }), null);
	assert.equal(cleanReport({ ...report, sites: { "My Client": 1 } }), null);
	assert.equal(cleanReport({ ...report, sites: { wordpress: -1 } }), null);
	assert.equal(cleanReport({ ...report, sites: { wordpress: 1.5 } }), null);
	assert.equal(cleanReport({ ...report, sites: [] }), null);
	// Extra fields are dropped, not stored.
	assert.deepEqual(cleanReport({ ...report, domain: "dev.client.local" }), report);
});

function fakeDb() {
	const rows = [];
	return {
		rows,
		prepare(sql) {
			return {
				bind(...args) {
					return {
						run: async () => {
							if (sql.startsWith("INSERT")) rows.push(args);
						},
					};
				},
			};
		},
	};
}

test("worker stores a valid report and refuses a bad one", async () => {
	const env = { DB: fakeDb(), STATS_TOKEN: "x".repeat(32) };
	const post = (body) =>
		worker.fetch(new Request("https://t.test/v1/report", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }), env);

	assert.equal((await post(report)).status, 204);
	assert.equal(env.DB.rows.length, 1);
	assert.equal(env.DB.rows[0][1], report.id);
	assert.equal(env.DB.rows[0][6], JSON.stringify(report.sites));

	assert.equal((await post({ ...report, id: "nope" })).status, 400);
	assert.equal((await post("{bad")).status, 400);
	assert.equal((await post("x".repeat(5000))).status, 413);
	assert.equal(env.DB.rows.length, 1);
});

test("worker stats need the token", async () => {
	const env = { DB: fakeDb(), STATS_TOKEN: "x".repeat(32) };
	const res = await worker.fetch(new Request("https://t.test/v1/stats"), env);
	assert.equal(res.status, 401);
	const wrong = await worker.fetch(new Request("https://t.test/v1/stats", { headers: { Authorization: "Bearer nope" } }), env);
	assert.equal(wrong.status, 401);
	const short = { ...env, STATS_TOKEN: "short" };
	const weak = await worker.fetch(new Request("https://t.test/v1/stats", { headers: { Authorization: "Bearer short" } }), short);
	assert.equal(weak.status, 401);
});
