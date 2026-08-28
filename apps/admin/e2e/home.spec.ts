import { test, expect } from "@playwright/test";

test("home redirects an unauthenticated visitor to sign-in", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();
});
