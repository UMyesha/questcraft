import { expect, type Page } from "@playwright/test";
import { createQuestLoopCampaign, type QuestLoopCampaign } from "../support/campaignFixture";
import { db } from "../support/db";

/**
 * Shared E2E helpers. Not a spec file: Playwright forbids test files importing
 * one another.
 */

export { db, type QuestLoopCampaign };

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

/**
 * The seeded demo account, which owns the fixture campaign.
 *
 * A freshly signed-up character has no campaign at all until Phase 6 builds one,
 * so assertions about real quests, regions and lock reasons need this account.
 * Run `npm run db:seed` before this suite.
 *
 * The fallback mirrors the development default in prisma/seed.ts, which refuses
 * to invent a password when NODE_ENV=production — so this is never a credential
 * that exists in a deployed database.
 */
export const DEMO_EMAIL = "demo@questcraft.dev";
const DEMO_DEV_PASSWORD = "guildmaster-demo-2026";

export function demoPassword(): string {
  return process.env.SEED_DEMO_PASSWORD ?? DEMO_DEV_PASSWORD;
}

export async function signInAsDemo(page: Page): Promise<void> {
  await page.goto("/login");
  await page.fill('input[name="email"]', DEMO_EMAIL);
  await page.fill('input[name="password"]', demoPassword());
  await page.click('button[type="submit"]');
  await page.waitForURL("**/play", { timeout: 30_000 });
  await expect(page.locator("canvas")).toHaveCount(1);
}

/* ── Reading the running game ──────────────────────────────────────────────
 *
 * A canvas is opaque to Playwright, so these read the live scenes through the
 * E2E-only `window.__questcraft` handle (D-007). They assert on game state, not
 * on pixels, which is why they are stable.
 */

export const TILE_SIZE = 16;

export interface HubState {
  running: boolean;
  x: number;
  y: number;
  /** The bobbing `[E]` glyph UIScene draws above the focused object. */
  promptKeyVisible: boolean;
  promptBarVisible: boolean;
  promptText: string;
  levelText: string;
  trackedText: string;
  /** False while an overlay holds the keyboard. */
  keyboardEnabled: boolean | null;
  /** The drawn fill of the HUD's XP bar, in [0, 1]. */
  xpFill: number;
  /** True while UIScene is working through its celebration queue. */
  playingFx: boolean;
}

export async function hubState(page: Page): Promise<HubState | null> {
  return page.evaluate(() => {
    const handle = (window as unknown as { __questcraft?: { game: unknown } }).__questcraft;
    const game = handle?.game as { scene: { keys: Record<string, unknown> } } | undefined;
    if (!game) return null;

    const hub = game.scene.keys.Hub as
      | {
          sys: { settings: { status: number } };
          player?: { sprite: { x: number; y: number } };
          input: { keyboard?: { enabled: boolean } };
        }
      | undefined;
    const ui = game.scene.keys.UI as
      | {
          promptKey?: { visible: boolean };
          promptPanel?: { visible: boolean };
          promptLabel?: { text: string };
          levelLabel?: { text: string };
          trackedLabel?: { text: string };
          xpFill?: number;
          playing?: boolean;
        }
      | undefined;
    if (!hub?.player || !ui?.promptLabel || !ui.promptKey || !ui.levelLabel) return null;

    const RUNNING = 5;
    return {
      running: hub.sys.settings.status === RUNNING,
      x: Math.round(hub.player.sprite.x),
      y: Math.round(hub.player.sprite.y),
      promptKeyVisible: ui.promptKey.visible,
      promptBarVisible: ui.promptPanel?.visible ?? false,
      promptText: ui.promptLabel.text,
      levelText: ui.levelLabel.text,
      trackedText: ui.trackedLabel?.text ?? "",
      keyboardEnabled: hub.input.keyboard?.enabled ?? null,
      xpFill: ui.xpFill ?? 0,
      playingFx: ui.playing ?? false,
    };
  });
}

/**
 * A fresh account with a real campaign.
 *
 * Phase 6 builds campaigns through the product; until then the test plants one
 * directly, which also gives every spec its own world — the seeded demo
 * account is shared, and these specs mutate what they touch.
 */
export async function enterHubWithCampaign(
  page: Page,
): Promise<{ email: string; world: QuestLoopCampaign; characterId: string }> {
  const email = await signUpAndAwaken(page);
  const character = await db.character.findFirstOrThrow({
    where: { user: { email } },
    select: { id: true },
  });
  const world = await createQuestLoopCampaign(character.id);

  // /play is a Server Component, so the new campaign arrives on the next load.
  await page.reload();
  await expect(page.locator("canvas")).toHaveCount(1);
  await waitForHub(page);

  return { email, world, characterId: character.id };
}

/** The ledger as the database holds it — the only authority worth asserting. */
export async function ledgerOf(characterId: string): Promise<{
  rows: number;
  totalXp: number;
  level: number;
}> {
  const [rows, character] = await Promise.all([
    db.xpEntry.count({ where: { characterId } }),
    db.character.findUniqueOrThrow({
      where: { id: characterId },
      select: { totalXp: true, level: true },
    }),
  ]);
  return { rows, totalXp: character.totalXp, level: character.level };
}

/**
 * Fails with the Guild's own refusal rather than with a timeout on some
 * attribute that never changed, which is far easier to act on.
 */
export async function expectNoQuestError(page: Page): Promise<void> {
  const refusals = await page.getByTestId("quest-error").allInnerTexts();
  expect(refusals, "the Guild refused the mutation").toEqual([]);
}

/** Walks to the Quest Board and opens it. */
export async function openQuestBoard(page: Page): Promise<void> {
  await teleport(page, 16, 13);
  await expect.poll(async () => (await hubState(page))?.promptKeyVisible ?? false).toBe(true);
  await page.keyboard.press("KeyE");
  await expect(page.getByTestId("quest-log")).toBeVisible();
}

/** Waits for the Hub scene itself — the loading flask is also non-blank. */
export async function waitForHub(page: Page): Promise<void> {
  await expect
    .poll(async () => (await hubState(page))?.running ?? false, { timeout: 30_000 })
    .toBe(true);
  // Give the game container the focus, so keystrokes reach Phaser at all.
  await page.locator("canvas").click({ position: { x: 8, y: 8 } });
}

/** Puts the player on a tile without walking there, for test speed. */
export async function teleport(page: Page, tileX: number, tileY: number): Promise<void> {
  await page.evaluate(
    ({ tileX, tileY, tile }) => {
      const game = (window as unknown as { __questcraft: { game: unknown } }).__questcraft.game as {
        scene: { keys: Record<string, { player: { sprite: { body: { reset(x: number, y: number): void } } } } | undefined> };
      };
      const hub = game.scene.keys.Hub;
      if (!hub) throw new Error("teleport: the Hub scene is not running");
      hub.player.sprite.body.reset(tileX * tile + tile / 2, tileY * tile + tile / 2);
    },
    { tileX, tileY, tile: TILE_SIZE },
  );
  // One or two frames for the scene to re-pick the focused interactable.
  await page.waitForTimeout(150);
}

/** Holds a key for real time, so the game loop can integrate movement. */
export async function hold(page: Page, key: string, ms: number): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
  await page.waitForTimeout(100);
}
