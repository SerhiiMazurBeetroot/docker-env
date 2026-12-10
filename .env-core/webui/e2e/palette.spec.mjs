/*
 * The ⌘K command palette: opens with the shortcut or the Search button, finds pages,
 * settings sections and sites by typed words, keeps recent commands, and fits a phone.
 * Only opens pages: site actions ("restart …") are not run against your real sites.
 */
import { test, expect } from "@playwright/test";
import { assertNoOverflow, signIn, watchProblems, webuiState } from "./helpers.mjs";

test.beforeEach(async ({ context }) => {
	await signIn(context);
});

const palette = (page) => page.getByRole("dialog", { name: "Command palette" });
const input = (page) => palette(page).getByRole("combobox");

// ⌘K before the page has hydrated does nothing: press again until the palette shows.
async function openPalette(page) {
	await expect(async () => {
		if (!(await palette(page).count())) await page.keyboard.press("ControlOrMeta+k");
		await expect(input(page)).toBeFocused({ timeout: 2000 });
	}).toPass({ timeout: 20000 });
}

test("the shortcut opens it; typed words open a settings section and a site", async ({ page }) => {
	const problems = watchProblems(page);
	await page.goto("/docs");
	await openPalette(page);
	await expect(input(page)).toBeFocused();

	await input(page).fill("settings alerts");
	await expect(palette(page).getByRole("option").first()).toHaveText(/Settings · Alerts/);
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\/settings\/alerts$/);
	await expect(page.getByRole("heading", { name: "Alerts" }).first()).toBeVisible();
	await expect(palette(page)).toHaveCount(0);

	const { projects } = await webuiState();
	const site = projects[0]?.domain;
	test.skip(!site, "no sites to open");
	await openPalette(page);
	await input(page).fill(site);
	await expect(palette(page).getByRole("option").first()).toHaveText(new RegExp(`^${site}`));
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(new RegExp(`\\?site=${site}$`));
	await expect(page.getByRole("heading", { name: site, level: 2 })).toBeVisible();

	// Recent commands come first with nothing typed, newest first.
	await openPalette(page);
	const options = palette(page).getByRole("option");
	await expect(options.nth(0)).toHaveText(new RegExp(`^${site}`));
	await expect(options.nth(1)).toHaveText(/Settings · Alerts/);

	await input(page).fill("zzzz-nothing");
	await expect(palette(page)).toContainText("Nothing matches");
	await page.keyboard.press("Escape");
	await expect(palette(page)).toHaveCount(0);
	problems.assertNone("command palette");
});

test("arrow keys move the choice; actions are listed for a site", async ({ page }) => {
	const { projects } = await webuiState();
	const site = projects[0]?.domain;
	test.skip(!site, "no sites");
	await page.goto("/");
	await openPalette(page);
	await input(page).fill(`rebuild ${site}`);
	const first = palette(page).getByRole("option").first();
	await expect(first).toHaveText(new RegExp(`Rebuild ${site}`));
	await expect(first).toHaveAttribute("aria-selected", "true");
	// The site's own entry, its sections and its actions: several to move through.
	await input(page).fill(site);
	await expect(palette(page).getByRole("option").nth(1)).toBeVisible();
	await page.keyboard.press("ArrowDown");
	await expect(first).toHaveAttribute("aria-selected", "false");
	await page.keyboard.press("ArrowUp");
	await expect(first).toHaveAttribute("aria-selected", "true");
	await page.keyboard.press("Escape");
});

test("the Search button opens it on a phone, and it fits the screen", async ({ page }) => {
	await page.setViewportSize({ width: 400, height: 800 });
	await page.goto("/");
	// A click before the page has hydrated does nothing, as with ⌘K: click again until it opens.
	await expect(async () => {
		if (!(await palette(page).count())) await page.getByRole("button", { name: "Search and run commands" }).click();
		await expect(input(page)).toBeFocused({ timeout: 2000 });
	}).toPass({ timeout: 20000 });
	// The pointer is still where Search was, over the list: a move event there picks that row
	// (rows follow the mouse), so put it in the corner, and press Enter only once New site is picked.
	await page.mouse.move(2, 798);
	await input(page).fill("new site");
	await expect(palette(page).getByRole("option", { selected: true })).toContainText("New site");
	await assertNoOverflow(page, "command palette at 400px");
	await page.keyboard.press("Enter");
	await expect(page).toHaveURL(/\?new=site$/);
	await expect(page.getByRole("heading", { name: "New site" })).toBeVisible();
	await page.getByRole("button", { name: "Cancel" }).click();
	await expect(page).toHaveURL(/\/$/);
});
