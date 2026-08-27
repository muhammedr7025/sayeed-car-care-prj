import { test, expect } from "@playwright/test";

test("home shows the detailer app heading (en locale) and next-job CTA", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /detailer app/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /start next job/i })).toBeVisible();
});
