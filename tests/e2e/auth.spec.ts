import { expect, test } from "@playwright/test";
import { E2E_PASSWORD, signUpAndAwaken } from "./helpers";

/**
 * The Phase 3 journey: sign up → awaken one character → reach a database-backed
 * world. Credentials are the deterministic path; GitHub OAuth is configured but
 * deliberately not automated against github.com.
 */
test.describe("account and character", () => {
  test("redirects an anonymous visitor away from the hub", async ({ page }) => {
    await page.goto("/play");
    await page.waitForURL("**/login", { timeout: 30_000 });
    await expect(page.getByRole("heading", { name: /Enter the Guild/i })).toBeVisible();
  });

  test("signs up, awakens a character, and receives a real snapshot", async ({ page }) => {
    await signUpAndAwaken(page);

    const probe = page.locator('[data-testid="world-snapshot"]');
    await expect(probe).toHaveAttribute("data-character-name", "E2E Nin");
    await expect(probe).toHaveAttribute("data-character-level", "1");
    await expect(probe).toHaveAttribute("data-total-xp", "0");
    // The spawn tile persisted at creation time.
    await expect(probe).toHaveAttribute("data-hub-tile-x", "20");
    await expect(probe).toHaveAttribute("data-hub-tile-y", "18");
  });

  test("keeps the character after a reload, and does not ask to awaken twice", async ({ page }) => {
    await signUpAndAwaken(page);

    await page.reload();
    await expect(page).toHaveURL(/\/play$/);
    await expect(page.locator('[data-testid="world-snapshot"]')).toHaveAttribute(
      "data-character-name",
      "E2E Nin",
    );

    // Going back to /awaken should bounce: one character per member.
    await page.goto("/awaken");
    await page.waitForURL("**/play", { timeout: 30_000 });
  });

  test("rejects bad credentials without revealing whether the account exists", async ({ page }) => {
    await page.goto("/login");
    await page.fill('input[name="email"]', "nobody@questcraft.test");
    await page.fill('input[name="password"]', E2E_PASSWORD);
    await page.click('button[type="submit"]');

    // Scoped to the form: Next's route announcer also carries role="alert".
    await expect(page.locator('form [role="alert"]')).toContainText(/not recognised/i);
    await expect(page).toHaveURL(/\/login$/);
  });

  test("signs in an existing account through the credentials path", async ({ page, context }) => {
    const email = await signUpAndAwaken(page);

    await context.clearCookies();
    await page.goto("/login");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', E2E_PASSWORD);
    await page.click('button[type="submit"]');

    await page.waitForURL("**/play", { timeout: 30_000 });
    await expect(page.locator('[data-testid="world-snapshot"]')).toHaveAttribute(
      "data-character-name",
      "E2E Nin",
    );
  });
});
