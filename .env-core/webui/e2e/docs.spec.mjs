/*
 * Docs on a phone: the guide list and the page's contents are closed above the text, so
 * the text starts on the first screen; following a link in either closes it again.
 * On a wide screen: the menu, its search, the contents that follow the text, and Next.
 */
import { test, expect } from "@playwright/test";
import { assertNoOverflow, signIn } from "./helpers.mjs";

test.beforeEach(async ({ context }) => {
	await signIn(context);
});

test("on a phone the text starts on the first screen, and the lists open and close", async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 812 });
	await page.goto("/docs/web-ui");
	const heading = page.locator("article h1");
	await expect(heading).toBeVisible();
	expect((await heading.boundingBox()).y, "the page title is on the first screen").toBeLessThan(500);

	const contents = page.locator("details", { hasText: "On this page" });
	await contents.locator("summary").click();
	await assertNoOverflow(page, "contents open");
	await contents.getByRole("link", { name: "Snapshots", exact: true }).click();
	await expect(contents).not.toHaveAttribute("open", "");
	const top = await page.locator("header").first().evaluate((node) => node.getBoundingClientRect().bottom);
	await expect.poll(async () => (await page.locator("#snapshots").boundingBox()).y, "the heading is on screen").toBeLessThan(400);
	expect((await page.locator("#snapshots").boundingBox()).y, "below the sticky top bar").toBeGreaterThanOrEqual(top);

	await page.evaluate(() => window.scrollTo(0, 0));
	const guides = page.locator("details", { hasText: "Guide:" });
	await guides.locator("summary", { hasText: "Guide:" }).click();
	await assertNoOverflow(page, "guides open");
	await guides.getByRole("link", { name: "Troubleshooting" }).click();
	await expect(page).toHaveURL(/\/docs\/troubleshooting$/);
	await expect(guides).not.toHaveAttribute("open", "");
});

test("on a wide screen the contents stand beside the text", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/docs/web-ui");
	const contents = page.getByRole("navigation", { name: "On this page" });
	await expect(contents).toBeVisible();
	const [side, text] = [await contents.boundingBox(), await page.locator("article").boundingBox()];
	expect(side.x, "right of the text").toBeGreaterThanOrEqual(text.x + text.width);
	await assertNoOverflow(page, "docs with contents");
});

test("the contents mark the section being read", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/docs/web-ui");
	const contents = page.getByRole("navigation", { name: "On this page" });
	const marked = contents.locator('[aria-current="true"]');
	await expect(marked).toHaveText("Sign in");
	await contents.getByRole("link", { name: "Snapshots", exact: true }).click();
	await expect(marked).toHaveText("Snapshots");
	await page.evaluate(() => window.scrollTo(0, 0));
	await expect(marked).toHaveText("Sign in");
});

test("the docs search finds a section, and Next opens the following guide", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/docs");
	const menu = page.getByRole("navigation", { name: "Docs pages" });
	const search = menu.getByRole("searchbox", { name: "Find in docs" });
	await search.fill("zzzz");
	await expect(menu.getByText("No guide matches this search.")).toBeVisible();
	await search.fill("crash alerts");
	await search.press("Enter");
	await expect(page).toHaveURL(/\/docs\/web-ui#crash-alerts$/);
	await expect(search).toHaveValue("");

	await page.goto("/docs");
	await page.getByRole("navigation", { name: "Previous and next page" }).getByRole("link", { name: /Next/ }).click();
	await expect(page).toHaveURL(/\/docs\/getting-started$/);
	await expect(menu.locator('[aria-current="page"]')).toHaveText("Getting started");
});
