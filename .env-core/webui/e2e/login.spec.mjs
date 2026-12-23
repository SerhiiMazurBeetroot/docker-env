/*
 * The login page, signed out. The sign-in answer is made up in the browser, so no token is
 * sent and no session is left behind.
 */
import { test, expect } from "@playwright/test";
import { assertNoOverflow } from "./helpers.mjs";

// WCAG contrast of an element's text on its own solid background.
function contrast(element) {
	const luminance = (color) => {
		const [r, g, b] = color
			.match(/[\d.]+/g)
			.slice(0, 3)
			.map((part) => part / 255)
			.map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const style = getComputedStyle(element);
	const [low, high] = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => a - b);
	return (high + 0.05) / (low + 0.05);
}

test("login page: guide, readable button, failed sign-in", async ({ page }) => {
	await page.route("**/api/auth/login", (route) =>
		route.fulfill({ status: 401, json: { ok: false, error: "Wrong token" } }),
	);
	await page.setViewportSize({ width: 375, height: 812 });
	await page.goto("/login");
	const main = page.getByRole("main");
	await expect(main).toHaveCount(1);
	await expect(main.getByText("Sign-in token", { exact: true })).toBeVisible();

	const button = main.getByRole("button", { name: "Sign in", exact: true });
	await expect(button).toBeDisabled();
	await main.getByLabel("Token").fill("not-a-token");
	await expect(button).toBeEnabled();
	for (const theme of ["neon", "dark", "light"]) {
		await page.evaluate((name) => {
			document.documentElement.dataset.theme = name;
		}, theme);
		await expect.poll(() => button.evaluate(contrast), { message: `${theme}: Sign in contrast` }).toBeGreaterThanOrEqual(4.5);
	}

	await button.click();
	await expect(main.getByRole("alert")).toHaveText("Wrong token");
	await assertNoOverflow(page, "login");
});
