/*
 * The Sites toolbar: every status filter can be picked and stays picked. All, Running and
 * Stopped are buttons; Building, Unused, Archived and Not managed (only while they have
 * something) are in More, which then shows the picked one's name. A filter missing from the
 * saved values once clicked straight back to All; this catches that kind of break.
 */
import { test, expect } from "@playwright/test";
import { signIn, watchProblems } from "./helpers.mjs";

test.beforeEach(async ({ context }) => {
	await signIn(context);
});

test("every status filter can be picked, then All again", async ({ page }) => {
	const problems = watchProblems(page);
	await page.goto("/");
	const status = page.getByRole("group", { name: "Status" });
	await expect(status.getByRole("button", { name: /^All/ })).toBeVisible();
	await expect(status.getByRole("button", { name: /^All/ })).not.toContainText("…");

	for (const name of ["Running", "Stopped", "All"]) {
		const button = status.getByRole("button", { name: new RegExp(`^${name}`) });
		await button.click();
		await expect(button).toHaveAttribute("aria-pressed", "true");
	}

	const more = status.getByRole("button", { name: /More|Building|Unused|Archived|Not managed/ });
	if (await more.count()) {
		await more.click();
		const items = page.getByRole("group", { name: "More statuses" }).getByRole("button");
		const labels = (await items.allInnerTexts()).map((text) => text.split("\n")[0].trim());
		expect(labels.length).toBeGreaterThan(0);
		for (const label of labels) {
			if (!(await page.getByRole("group", { name: "More statuses" }).isVisible())) await more.click();
			await page.getByRole("group", { name: "More statuses" }).getByRole("button").filter({ hasText: label }).click();
			await expect(more).toHaveAttribute("aria-pressed", "true");
			await expect(more).toContainText(label);
			if (label === "Not managed") await expect(page.getByText("docker-env does not manage")).toBeVisible();
		}
	}

	await status.getByRole("button", { name: /^All/ }).click();
	await expect(status.getByRole("button", { name: /^All/ })).toHaveAttribute("aria-pressed", "true");
	problems.assertNone("status filters");
});

test("the toolbar stays on one line at 1440 px", async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto("/");
	const status = page.getByRole("group", { name: "Status" });
	const search = page.getByRole("textbox", { name: /Search sites/ });
	await expect(status).toBeVisible();
	const [a, b] = [await status.boundingBox(), await search.boundingBox()];
	expect(Math.abs(a.y - b.y), "Status sits beside the search box").toBeLessThan(4);
});

test("the More menu fits on a phone", async ({ page }) => {
	await page.setViewportSize({ width: 400, height: 800 });
	await page.goto("/");
	// Counts in: the More menu is only there once the list says something needs it.
	await expect(page.getByRole("group", { name: "Status" }).getByRole("button", { name: /^All/ })).not.toContainText("…");
	const more = page.getByRole("group", { name: "Status" }).getByRole("button", { name: /More|Building|Unused|Archived|Not managed/ });
	test.skip(!(await more.count()), "no rare statuses right now, so no More menu");
	await more.click();
	const menu = page.getByRole("group", { name: "More statuses" });
	await expect(menu).toBeVisible();
	const box = await menu.boundingBox();
	expect(box.x, "menu starts on screen").toBeGreaterThanOrEqual(0);
	expect(box.x + box.width, "menu ends on screen").toBeLessThanOrEqual(400);
	await page.keyboard.press("Escape");
	await expect(menu).toHaveCount(0);
});
