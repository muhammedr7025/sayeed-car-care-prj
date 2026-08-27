import { test, expect } from "@playwright/test";

test("home shows the admin portal heading and pricing CTA", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /admin portal/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /open pricing rules/i })).toBeVisible();
});
