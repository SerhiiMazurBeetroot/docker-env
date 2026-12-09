/*
 * Every dialog goes through app/components/ui/Dialog.js. These check that behaviour on
 * New site (opened and closed without creating anything): it is announced as a dialog
 * with its title, focus moves in and stays in, Escape and the backdrop close it, and
 * focus goes back to the button that opened it. The page behind does not scroll.
 */
import { test, expect } from "@playwright/test";
import { signIn, watchProblems } from "./helpers.mjs";

test.beforeEach(async ({ context }) => {
	await signIn(context);
});

async function openNewSite(page) {
	const button = page.getByRole("main").getByRole("button", { name: "New site", exact: true }).first();
	await expect(button).toBeEnabled();
	await button.click();
	const dialog = page.getByRole("dialog", { name: "New site" });
	await expect(dialog).toBeVisible();
	return { button, dialog };
}

test("New site: named dialog, focus inside, Escape closes and focus returns", async ({ page }) => {
	const problems = watchProblems(page);
	await page.goto("/");
	const { button, dialog } = await openNewSite(page);
	await expect(dialog).toHaveAttribute("aria-modal", "true");
	await expect(page.locator("html")).toHaveCSS("overflow", "hidden");

	// Focus starts inside and Tab never leaves it, forwards or backwards.
	await expect.poll(() => dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
	for (let i = 0; i < 12; i += 1) {
		await page.keyboard.press("Tab");
		expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
	}
	for (let i = 0; i < 12; i += 1) {
		await page.keyboard.press("Shift+Tab");
		expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
	}

	await page.keyboard.press("Escape");
	await expect(dialog).toHaveCount(0);
	await expect(button).toBeFocused();
	await expect(page.locator("html")).not.toHaveCSS("overflow", "hidden");
	problems.assertNone("New site dialog");
});

test("New site: the backdrop and the close button close it", async ({ page }) => {
	await page.goto("/");
	let { dialog } = await openNewSite(page);
	await page.mouse.click(5, 5);
	await expect(dialog).toHaveCount(0);

	({ dialog } = await openNewSite(page));
	await dialog.getByRole("button", { name: "Close" }).click();
	await expect(dialog).toHaveCount(0);
});

test("dialogs stack: the palette over Import, Escape closes the top one first", async ({ page }) => {
	await page.goto("/");
	const { dialog } = await openNewSite(page);
	await dialog.getByRole("button", { name: "Import from a file…" }).click();
	const importDialog = page.getByRole("dialog", { name: "Import a site" });
	await expect(importDialog).toBeVisible();
	await expect(page.getByRole("dialog", { name: "New site" })).toHaveCount(0);

	await page.keyboard.press("ControlOrMeta+k");
	const palette = page.getByRole("dialog", { name: "Command palette" });
	await expect(palette).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(palette).toHaveCount(0);
	await expect(importDialog).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(importDialog).toHaveCount(0);
});
