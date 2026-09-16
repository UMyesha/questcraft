import { expect, test } from "@playwright/test";

test("placeholder page renders with the palette applied", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "QuestCraft" })).toBeVisible();

  const panelColor = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--qc-ui-panel").trim(),
  );
  expect(panelColor).toMatch(/^#[0-9a-f]{6}$/);
});
