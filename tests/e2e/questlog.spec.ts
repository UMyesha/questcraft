import { expect, test, type Page } from "@playwright/test";
import { hubState, signInAsDemo, teleport, waitForHub } from "./helpers";

/**
 * The read-only overlays against a real campaign.
 *
 * Signing up gives you a character with no campaign until Phase 6, so this suite
 * uses the seeded demo account, which owns the `python-path` fixture. Seed it
 * first:  SEED_DEMO_PASSWORD=<password> npm run db:seed
 *
 * Every assertion here is about values the SERVER computed. Nothing in React or
 * Phaser re-derives availability, levels or display states, so if the engine and
 * the overlay ever disagree, these fail.
 */

const QUEST_BOARD = { tileX: 16, tileY: 13 } as const;
const GUILD_MASTER = { tileX: 8, tileY: 7 } as const;
const ACADEMY_DOOR = { tileX: 20, tileY: 6 } as const;
const WORKSHOP_DOOR = { tileX: 31, tileY: 7 } as const;
const CHARACTER_MIRROR = { tileX: 10, tileY: 24 } as const;

async function open(page: Page, spot: { tileX: number; tileY: number }): Promise<void> {
  await signInAsDemo(page);
  await waitForHub(page);
  await teleport(page, spot.tileX, spot.tileY);
  await expect.poll(async () => (await hubState(page))?.promptKeyVisible ?? false).toBe(true);
  await page.keyboard.press("KeyE");
  await expect(page.getByRole("dialog")).toBeVisible();
}

test.describe("The Quest Log", () => {
  test("shows the seeded campaign grouped by region, in campaign order", async ({ page }) => {
    await open(page, QUEST_BOARD);
    const log = page.getByTestId("quest-log");

    await expect(log).toContainText("Forgotten Syntax");
    await expect(log).toContainText("Data Caverns");
    await expect(log).toContainText("The Serpent's Archive");

    // textContent, not innerText: the heading is uppercased by CSS.
    const regionTitles = await log.locator(".qc-region__title").allTextContents();
    expect(regionTitles[0]).toContain("Forgotten Syntax");
    expect(regionTitles[1]).toContain("Data Caverns");

    // Later regions are not open yet, and the log says so in world language.
    expect(regionTitles[1]).toContain("SEALED");
  });

  test("marks the root quest READY and a gated quest SEALED with a readable reason", async ({
    page,
  }) => {
    await open(page, QUEST_BOARD);

    // Seeded ids are derived from the fixture keys, so they are stable to assert.
    const root = page.locator('li[data-quest-id="qst_python-path_variables"]');
    await expect(root.locator(".qc-quest__title")).toHaveText("Variables & Types");
    // `variables` has no prerequisites, so the engine reports it available.
    await expect(root).toHaveAttribute("data-state", "READY");
    await expect(root.locator(".qc-quest__reason")).toHaveCount(0);

    // `conditionals` requires it, so it is sealed — and the reason comes from the
    // domain's describeAvailability, not from a string built in the component.
    const sealed = page.locator('li[data-quest-id="qst_python-path_conditionals"]');
    await expect(sealed).toHaveAttribute("data-state", "SEALED");
    await expect(sealed.locator(".qc-quest__reason")).toContainText("Variables & Types");

    // `file-handling` is gated on an OR group, which must read as one requirement.
    const anyOf = page.locator('li[data-quest-id="qst_python-path_file-handling"]');
    await expect(anyOf).toHaveAttribute("data-state", "SEALED");
    await expect(anyOf.locator(".qc-quest__reason")).toHaveCount(1);
  });

  test("announces boss quests as trials without repeating the word", async ({ page }) => {
    await open(page, QUEST_BOARD);

    const boss = page.locator('li[data-quest-id="qst_python-path_cli-adventure"]');
    await expect(boss).toHaveAttribute("data-kind", "BOSS");
    // The fixture already titles it "Trial: …", so the panel must not prepend
    // another "TRIAL:".
    await expect(boss.locator(".qc-quest__title")).toHaveText("Trial: Build a CLI Adventure");
  });

  test("offers a control only where the engine allows the transition", async ({ page }) => {
    await open(page, QUEST_BOARD);

    // `variables` has no prerequisites, so it can be accepted.
    await expect(page.getByTestId("accept-qst_python-path_variables")).toBeVisible();

    // Everything sealed offers nothing — and this test never clicks, so the
    // seeded demo account is left exactly as it was found.
    for (const sealed of ["conditionals", "loops", "functions"]) {
      await expect(
        page.getByTestId(`accept-qst_python-path_${sealed}`),
        `${sealed} must offer nothing`,
      ).toHaveCount(0);
    }
    await expect(page.locator('li.qc-quest[data-state="SEALED"] button')).toHaveCount(0);
  });
});

test.describe("The other overlays", () => {
  test("the Guild Master reports the campaign's standing and its regions", async ({ page }) => {
    await open(page, GUILD_MASTER);

    await expect(page.getByTestId("campaign-title")).toHaveText("The Python Path");
    await expect(page.getByTestId("campaign-status")).toContainText("ACTIVE");
    await expect(page.getByTestId("region-map")).toContainText("OPEN");
    await expect(page.getByTestId("region-map")).toContainText("SEALED");
  });

  test("the Academy lists the campaign's skills with their rank", async ({ page }) => {
    await open(page, ACADEMY_DOOR);

    const skills = page.getByTestId("skills-panel");
    await expect(skills.locator("li")).not.toHaveCount(0);
    await expect(skills).toContainText("tier 0");
  });

  test("the Workshop lists the trials and why they are sealed", async ({ page }) => {
    await open(page, WORKSHOP_DOOR);

    const trials = page.getByTestId("boss-trials");
    await expect(trials).toContainText("Trial: Build a CLI Adventure");
    await expect(trials).toContainText("Trial: Build a Data Tracker");
    await expect(trials.locator(".qc-quest__reason").first()).not.toBeEmpty();
  });

  test("the Character Mirror shows the server-computed level", async ({ page }) => {
    await open(page, CHARACTER_MIRROR);

    await expect(page.getByTestId("character-name")).toHaveText("Nin");
    // Seeded with no XP: the domain curve puts that at level 1, and the HUD in
    // the canvas must agree with the overlay.
    await expect(page.getByTestId("character-level")).toHaveText("1");
    await expect(page.getByTestId("character-xp")).toContainText("0 XP");

    await page.keyboard.press("Escape");
    expect((await hubState(page))!.levelText).toBe("LV 1");
  });
});
