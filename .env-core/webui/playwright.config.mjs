// Smoke tests for the Web UI pages (npm run test:e2e). They open the running Web UI
// (WEBUI_URL, default http://localhost:7777) in your installed Google Chrome, signed in
// with the token from WEBUI_TOKEN or .env-core/data/settings.log, and only look: no test
// starts, stops or changes a site. See e2e/pages.spec.mjs for what they check.
import os from "node:os";
import path from "node:path";
import { defineConfig } from "@playwright/test";

export default defineConfig({
	testDir: "e2e",
	testMatch: "**/*.spec.mjs",
	// next dev compiles each page the first time it is opened.
	timeout: 90_000,
	expect: { timeout: 20_000 },
	fullyParallel: true,
	workers: 3,
	retries: 0,
	reporter: [["list"]],
	// Outside the project: a new folder in it would restart next dev (dev-folder-watch.js).
	outputDir: path.join(os.tmpdir(), "docker-env-webui-e2e"),
	use: {
		baseURL: process.env.WEBUI_URL || "http://localhost:7777",
		channel: "chrome",
		headless: true,
		colorScheme: "dark",
	},
});
