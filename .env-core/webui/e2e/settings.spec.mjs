/*
 * Settings kept in the browser (app/lib/storedValue.js): a choice on Settings →
 * Appearance applies at once, is still there after a reload, and reaches another open
 * tab. Runs in Playwright's own fresh browser profile, so your Chrome is not touched.
 */
import { test, expect } from "@playwright/test";
import { signIn, watchProblems } from "./helpers.mjs";

test.beforeEach(async ({ context }) => {
	await signIn(context);
});

function choice(page, label) {
	return page.locator("main button[aria-pressed]", { hasText: new RegExp(`^${label}$`) });
}

test("theme and layout choices are remembered and shared between tabs", async ({ context, page }) => {
	const problems = watchProblems(page);
	await page.goto("/settings/appearance");
	await expect(choice(page, "Neon")).toHaveAttribute("aria-pressed", "true");
	const other = await context.newPage();
	await other.goto("/settings/appearance");
	await expect(choice(other, "Comfortable")).toHaveAttribute("aria-pressed", "true");

	await choice(page, "Light").click();
	await choice(page, "Compact").click();
	await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
	await expect(choice(page, "Compact")).toHaveAttribute("aria-pressed", "true");

	// The other tab follows without a reload.
	await expect(other.locator("html")).toHaveAttribute("data-theme", "light");
	await expect(choice(other, "Compact")).toHaveAttribute("aria-pressed", "true");

	await page.reload();
	await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
	await expect(choice(page, "Light")).toHaveAttribute("aria-pressed", "true");
	await expect(choice(page, "Compact")).toHaveAttribute("aria-pressed", "true");
	problems.assertNone("settings/appearance");
});

test("accent, sidebar, motion and glow choices apply and are remembered", async ({ page }) => {
	const problems = watchProblems(page);
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/settings/appearance");
	const html = page.locator("html");
	const sidebar = page.locator("aside");
	await expect(choice(page, "Default")).toHaveAttribute("aria-pressed", "true");
	await expect(sidebar).toHaveCSS("width", "224px");
	const neonAccent = await html.evaluate((el) => getComputedStyle(el).getPropertyValue("--accent").trim());

	await choice(page, "Violet").click();
	await choice(page, "Narrow").click();
	await page.getByRole("switch", { name: "Reduce motion" }).click();
	await page.getByRole("switch", { name: "Glow effects" }).click();

	await expect(html).toHaveAttribute("data-accent", "violet");
	await expect(html).toHaveAttribute("data-sidebar", "narrow");
	await expect(html).toHaveAttribute("data-motion", "reduce");
	await expect(html).toHaveAttribute("data-glow", "off");
	await expect(sidebar).toHaveCSS("width", "64px");
	expect(await html.evaluate((el) => getComputedStyle(el).getPropertyValue("--accent").trim())).not.toBe(neonAccent);
	// Nav names stay for screen readers in the narrow sidebar.
	await expect(sidebar.getByRole("link", { name: "Settings" })).toBeVisible();

	await page.reload();
	await expect(html).toHaveAttribute("data-accent", "violet");
	await expect(html).toHaveAttribute("data-sidebar", "narrow");
	await expect(page.getByRole("switch", { name: "Reduce motion" })).toHaveAttribute("aria-checked", "true");
	await expect(page.getByRole("switch", { name: "Glow effects" })).toHaveAttribute("aria-checked", "false");

	// Back to the defaults: the attributes go away.
	await choice(page, "Default").click();
	await choice(page, "Full").click();
	await expect(html).not.toHaveAttribute("data-accent", /.*/);
	await expect(html).not.toHaveAttribute("data-sidebar", /.*/);
	problems.assertNone("settings/appearance");
});

test("the sidebar button collapses and expands the sidebar", async ({ page }) => {
	const problems = watchProblems(page);
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/settings/appearance");
	const sidebar = page.locator("aside");
	await expect(sidebar).toHaveCSS("width", "224px");

	await sidebar.getByRole("button", { name: "Collapse sidebar" }).click();
	await expect(sidebar).toHaveCSS("width", "64px");
	// The picker on the page shows the same setting.
	await expect(choice(page, "Narrow")).toHaveAttribute("aria-pressed", "true");

	await page.reload();
	await expect(sidebar).toHaveCSS("width", "64px");

	const expand = sidebar.getByRole("button", { name: "Expand sidebar" });
	await expand.focus();
	await page.keyboard.press("Enter");
	await expect(sidebar).toHaveCSS("width", "224px");
	await expect(choice(page, "Full")).toHaveAttribute("aria-pressed", "true");

	// Phones have the top bar instead.
	await page.setViewportSize({ width: 375, height: 800 });
	await expect(sidebar).toBeHidden();
	problems.assertNone("sidebar button");
});
