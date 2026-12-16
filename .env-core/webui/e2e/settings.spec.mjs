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
