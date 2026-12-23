/*
 * System → Health: passing checks stay closed until asked for, so Services start near the
 * top. Works with failing checks too: those always show.
 */
import { test, expect } from "@playwright/test";
import { assertNoOverflow, signIn } from "./helpers.mjs";

test("Health opens the whole list of checks and closes it again", async ({ context, page }) => {
	await signIn(context);
	await page.setViewportSize({ width: 375, height: 812 });
	await page.goto("/?view=system");
	const rows = page.locator("#health-checks > li");
	const show = page.getByRole("button", { name: "Show all checks" });
	await expect(show).toHaveAttribute("aria-expanded", "false");
	const closed = await rows.count();

	await show.click();
	await expect(rows).not.toHaveCount(closed);
	expect(await rows.count(), "all checks").toBeGreaterThan(closed);
	await assertNoOverflow(page, "Health open");

	await page.getByRole("button", { name: "Hide passing checks" }).click();
	await expect(rows).toHaveCount(closed);
});
