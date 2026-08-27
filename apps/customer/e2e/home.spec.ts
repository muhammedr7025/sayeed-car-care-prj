import { test, expect } from "@playwright/test";

test("home shows the portal heading and booking CTA", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /customer portal/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /book a wash/i })).toBeVisible();
});
