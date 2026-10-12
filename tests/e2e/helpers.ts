import { expect, type Page } from "@playwright/test";

/**
 * Shared E2E helpers. Not a spec file: Playwright forbids test files importing
 * one another.
 */

export const E2E_PASSWORD = "a-sufficiently-long-password";

export function uniqueEmail(): string {
  return `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@questcraft.test`;
}

/** Signs up a fresh account and awakens its character — /play requires both. */
export async function signUpAndAwaken(page: Page, name = "E2E Nin"): Promise<string> {
  const email = uniqueEmail();

  await page.goto("/signup");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', E2E_PASSWORD);
  await page.click('button[type="submit"]');

  await page.waitForURL("**/awaken", { timeout: 30_000 });
  await page.fill('input[name="name"]', name);
  await page.click('button[type="submit"]');
  await page.waitForURL("**/play", { timeout: 30_000 });

  return email;
}

/** Signs up, awakens, and waits for the Phaser canvas to mount. */
export async function enterHub(page: Page): Promise<string> {
  const email = await signUpAndAwaken(page);
  await expect(page.locator("canvas")).toHaveCount(1);
  return email;
}
