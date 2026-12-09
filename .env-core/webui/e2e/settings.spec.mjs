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
