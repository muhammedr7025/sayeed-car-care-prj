import { test, expect } from "@playwright/test";

test("home shows the manager portal heading and dispatch CTA", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /manager portal/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /open dispatch board/i })).toBeVisible();
});
