/*
 * Every Web UI page, and every section of every site page, at a phone, a tablet and a
 * desktop width. Each one must load without errors, show its title, and fit the screen
 * (nothing sticking out to the right). Read-only: tests open pages and section tabs,
 * nothing that starts, stops or changes a site.
 */
import { test, expect } from "@playwright/test";
import { WIDTHS, assertNoErrorOverlay, assertNoOverflow, signIn, watchProblems, webuiState } from "./helpers.mjs";

const { projects, features } = await webuiState();

const PAGES = [
	{ path: "/", eyebrow: "Local containers", title: "Sites" },
	{ path: "/?view=system", eyebrow: "Shared services", title: "System" },
	{ path: "/docs", crumb: "Docs", title: "Documentation" },
	// Developer pages, only in development mode (ENV_MODE=development).
	...(features.updates
		? [
				{ path: "/updates", eyebrow: "Developer", title: "Updates" },
				{ path: "/docs/dev", crumb: "Developer docs" },
			]
		: []),
];

async function settle(page) {
	// The live stream keeps the network busy, so wait for content instead of idle,
	// then a moment for layout (fonts, charts) to finish.
	await page.waitForLoadState("domcontentloaded");
	await page.waitForTimeout(600);
}

async function checkHeader(page, { eyebrow, title, crumb }) {
	// A docs page: breadcrumbs over the guide's own title.
	if (crumb) {
		await expect(page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link")).toHaveText(crumb);
		await expect(page.locator("article h1")).toHaveText(title || /./);
		return;
	}
	const header = page.locator("main header").first();
	await expect(header.locator("h2")).toHaveText(new RegExp(`^${title}`));
	await expect(header.locator("p").first()).toHaveText(new RegExp(eyebrow, "i"));
}

for (const width of WIDTHS) {
	test.describe(`${width}px`, () => {
		test.use({ viewport: { width, height: 900 } });

		test.beforeEach(async ({ context }) => {
			await signIn(context);
		});

		for (const item of PAGES) {
			test(`page ${item.path}`, async ({ page }) => {
				const problems = watchProblems(page);
				const response = await page.goto(item.path);
				expect(response?.status(), `${item.path} status`).toBeLessThan(400);
				await checkHeader(page, item);
				await settle(page);
				await assertNoErrorOverlay(page, item.path);
				await assertNoOverflow(page, item.path);
				problems.assertNone(item.path);
			});
		}

		test("settings: every section", async ({ page }) => {
			const problems = watchProblems(page);
			await page.goto("/settings");
			await checkHeader(page, { eyebrow: "Preferences", title: "Settings" });
			const links = page.locator('nav[aria-label="Settings"] a');
			await expect(links.first()).toBeVisible();
			const hrefs = await links.evaluateAll((items) => items.map((item) => item.getAttribute("href")));
			expect(hrefs.length, "settings sections").toBeGreaterThan(3);
			// After a code change next dev compiles every section again, so the time allowed grows
			// with their number. A section that hangs still fails within a minute, by its address.
			test.setTimeout(60_000 + hrefs.length * 30_000);
			for (const href of hrefs) {
				const response = await page.goto(href, { timeout: 60_000 });
				expect(response?.status(), `${href} status`).toBeLessThan(400);
				await expect(page.locator("main h3").first()).toBeVisible();
				await settle(page);
				await assertNoErrorOverlay(page, href);
				await assertNoOverflow(page, href);
			}
			problems.assertNone("settings");
		});

		if (features.updates) {
			test("updates: every section", async ({ page }) => {
				const problems = watchProblems(page);
				await page.goto("/updates");
				await checkHeader(page, { eyebrow: "Developer", title: "Updates" });
				const links = page.locator('nav[aria-label="Updates"] a');
				await expect(links.first()).toBeVisible();
				const hrefs = await links.evaluateAll((items) => items.map((item) => item.getAttribute("href")));
				expect(hrefs, "updates sections").toContain("/updates/npm");
				for (const href of hrefs) {
					const response = await page.goto(href);
					expect(response?.status(), `${href} status`).toBeLessThan(400);
					await expect(page.locator("main h3").first()).toBeVisible();
					await settle(page);
					// A row with steps opens them.
					const row = page.locator("main li > button[aria-expanded]").first();
					if (await row.count()) {
						await row.click();
						await expect(row).toHaveAttribute("aria-expanded", "true");
					}
					await assertNoErrorOverlay(page, href);
					await assertNoOverflow(page, href);
				}
				problems.assertNone("updates");
			});
		}

		for (const project of projects) {
			test(`site ${project.domain}: every section`, async ({ page }) => {
				const problems = watchProblems(page);
				const path = `/?site=${encodeURIComponent(project.domain)}`;
				const response = await page.goto(path);
				expect(response?.status(), `${path} status`).toBeLessThan(400);
				await expect(page.locator("main h2").first()).toHaveText(project.domain);
				// Overview → At a glance: the first panel.
				await expect(page.getByRole("main").getByText("At a glance", { exact: true })).toBeVisible();
				await expect(page.getByRole("main").getByText("Size on disk", { exact: true })).toBeVisible();
				const tabs = page.locator('nav[aria-label="Site sections"] button');
				await expect(tabs.first()).toBeVisible();
				const names = await tabs.allInnerTexts();
				expect(names.length, "site sections").toBeGreaterThan(2);
				for (let index = 0; index < names.length; index += 1) {
					const name = names[index].split("\n")[0].trim();
					await tabs.nth(index).click();
					await expect(tabs.nth(index)).toHaveAttribute("aria-current", /.+/);
					await settle(page);
					const where = `${project.domain} → ${name}`;
					await assertNoErrorOverlay(page, where);
					await assertNoOverflow(page, where);
				}
				problems.assertNone(project.domain);
			});
		}
	});
}
