import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";

const here = path.dirname(fileURLToPath(import.meta.url));
export const BASE_URL = process.env.WEBUI_URL || "http://localhost:7777";
export const WIDTHS = [400, 800, 1440];

// The sign-in token, read like the server does (lib/auth.js). Never printed.
export function webuiToken() {
	const fromEnv = String(process.env.WEBUI_TOKEN || "").trim();
	if (fromEnv) return fromEnv;
	const envDir = process.env.ENV_DIR || path.resolve(here, "../../..");
	try {
		const line = fs
			.readFileSync(path.join(envDir, ".env-core/data/settings.log"), "utf8")
			.split(/\r?\n/)
			.find((row) => row.startsWith("WEBUI_TOKEN="));
		return (line || "")
			.slice("WEBUI_TOKEN=".length)
			.trim()
			.replace(/^(['"])(.*)\1$/, "$2");
	} catch {
		return "";
	}
}

// Signs the browser in with the Bearer header, as scripts do, rather than the login
// page: that would leave a new sign-in session in webui-sessions.json on every run.
// Only requests to the Web UI's own origin get it: setExtraHTTPHeaders would send the
// token to every host the page loads from (web fonts too, whose CORS check then fails).
export async function signIn(context) {
	const token = webuiToken();
	if (!token) throw new Error("No WEBUI_TOKEN in the environment or .env-core/data/settings.log");
	const origin = new URL(BASE_URL).origin;
	await context.route(
		(url) => url.origin === origin,
		(route) => route.continue({ headers: { ...route.request().headers(), authorization: `Bearer ${token}` } }),
	);
}

// The site list and feature flags, from the running Web UI.
export async function webuiState() {
	let response;
	try {
		response = await fetch(`${BASE_URL}/api/projects`, { headers: { Authorization: `Bearer ${webuiToken()}` } });
	} catch {
		throw new Error(`The Web UI is not answering at ${BASE_URL}. Start it (Web UI menu → Start) and run the tests again.`);
	}
	const body = await response.json().catch(() => ({}));
	if (!response.ok || !body.ok) throw new Error(`GET /api/projects answered ${response.status}: ${body.error || "no list"}`);
	return { projects: body.projects || [], features: body.features || {} };
}

/*
 * Watches a page for problems: uncaught errors, console errors and failed requests to
 * the Web UI itself. Call before the first navigation; check with problems.assertNone().
 */
export function watchProblems(page) {
	const found = [];
	page.on("pageerror", (error) => found.push(`page error: ${error.message}`));
	page.on("console", (message) => {
		if (message.type() !== "error") return;
		const text = message.text();
		// The live stream reconnecting when a test ends mid-request is not a page problem.
		if (/EventSource|net::ERR_ABORTED/.test(text)) return;
		found.push(`console error: ${text.slice(0, 300)}`);
	});
	page.on("response", (response) => {
		const url = response.url();
		if (!url.startsWith(BASE_URL) || response.status() < 400) return;
		found.push(`${response.status()} ${url.slice(BASE_URL.length)}`);
	});
	return {
		assertNone(where) {
			expect(found, `${where}: problems on the page`).toEqual([]);
		},
	};
}

// Elements of the page content that stick out past the right edge (the page scrolls
// sideways). Scrolling strips (the section tabs on a phone, wide tables that scroll on
// their own) are left out: what is inside them may be wider by design.
export async function overflow(page) {
	return page.evaluate(() => {
		const width = document.documentElement.clientWidth;
		const scrolls = (el) => {
			for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
				const style = getComputedStyle(node);
				if (/(auto|scroll|hidden)/.test(style.overflowX) && node.scrollWidth > node.clientWidth) return true;
			}
			return false;
		};
		const offenders = [...document.querySelectorAll("main *, header *, section *")]
			.filter((el) => {
				const box = el.getBoundingClientRect();
				return box.width > 0 && box.right > width + 1 && !scrolls(el);
			})
			.slice(0, 5)
			.map((el) => {
				const name =
					el.tagName.toLowerCase() +
					(el.className && typeof el.className === "string" ? `.${el.className.split(" ").slice(0, 3).join(".")}` : "");
				return `${name} "${(el.textContent || "").trim().slice(0, 40)}" ends at ${Math.round(el.getBoundingClientRect().right)}px`;
			});
		return { pageWidth: document.documentElement.scrollWidth, width, offenders };
	});
}

export async function assertNoOverflow(page, where) {
	const result = await overflow(page);
	expect(result.offenders, `${where}: content wider than the ${result.width}px screen`).toEqual([]);
	expect(result.pageWidth, `${where}: the page scrolls sideways`).toBeLessThanOrEqual(result.width + 1);
}

// The Next.js dev error overlay (build errors such as "Module not found").
export async function assertNoErrorOverlay(page, where) {
	const shown = await page.evaluate(() => {
		const portal = document.querySelector("nextjs-portal");
		const root = portal?.shadowRoot;
		return Boolean(root?.querySelector("[data-nextjs-dialog], [data-nextjs-dialog-overlay]"));
	});
	expect(shown, `${where}: Next.js error overlay`).toBe(false);
}
