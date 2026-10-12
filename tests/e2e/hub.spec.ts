import { expect, test, type Page } from "@playwright/test";
import { signUpAndAwaken } from "./helpers";

const BASE_WIDTH = 320;
const BASE_HEIGHT = 180;

/** Shape of the debug handle GameHost exposes (Phase 9 grows this into the test API). */
interface HubProbe {
  scene: string;
  x: number;
  y: number;
  anim: string | null;
  scrollX: number;
  scrollY: number;
}

async function openHub(page: Page): Promise<void> {
  await signUpAndAwaken(page);
  await expect(page.locator("canvas")).toHaveCount(1);
  // Wait for the Hub scene itself: the loading flask is also non-blank, so
  // "something is drawn" would be far too weak an assertion.
  await expect.poll(async () => probe(page).then((state) => state?.scene ?? null), { timeout: 30_000 }).toBe("Hub");
  await page.locator("canvas").click({ position: { x: 10, y: 10 } });
}

async function probe(page: Page): Promise<HubProbe | null> {
  return page.evaluate(() => {
    const game = (window as unknown as { __questcraft?: { game: unknown } }).__questcraft?.game as
      | { scene: { keys: Record<string, unknown> } }
      | undefined;
    if (!game) return null;
    const hub = game.scene.keys.Hub as
      | {
          sys: { settings: { status: number } };
          player?: { sprite: { x: number; y: number; anims: { currentAnim: { key: string } | null } } };
          cameras: { main: { scrollX: number; scrollY: number } };
        }
      | undefined;
    if (!hub?.player) return null;
    const RUNNING = 5;
    return {
      scene: hub.sys.settings.status === RUNNING ? "Hub" : `status:${hub.sys.settings.status}`,
      x: hub.player.sprite.x,
      y: hub.player.sprite.y,
      anim: hub.player.sprite.anims.currentAnim?.key ?? null,
      scrollX: hub.cameras.main.scrollX,
      scrollY: hub.cameras.main.scrollY,
    };
  });
}

/** Holds a key for real time so the game loop can integrate movement. */
async function hold(page: Page, key: string, ms: number): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
  await page.waitForTimeout(100);
}

test.describe("Guild Town", () => {
  test("mounts exactly one canvas at the fixed backing resolution", async ({ page }) => {
    await signUpAndAwaken(page);

    const canvas = page.locator("canvas");
    await expect(canvas).toHaveCount(1);

    // The deterministic half of the pixel-perfect contract: the backing store is
    // exactly 320x180 and is upscaled only by whole numbers. No screenshot, so
    // no WebGL flake — this fails instantly if Scale.FIT ever creeps back in.
    await expect(canvas).toHaveAttribute("width", String(BASE_WIDTH));
    await expect(canvas).toHaveAttribute("height", String(BASE_HEIGHT));

    await expect
      .poll(async () => canvas.evaluate((element) => Math.round(element.getBoundingClientRect().width)))
      .toBeGreaterThan(0);

    const size = await canvas.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return { width: Math.round(rect.width), height: Math.round(rect.height) };
    });
    expect(size.width % BASE_WIDTH, `css width ${size.width}`).toBe(0);
    expect(size.height % BASE_HEIGHT, `css height ${size.height}`).toBe(0);
    expect(size.width / BASE_WIDTH).toBe(size.height / BASE_HEIGHT);
  });

  test("exposes the debug handle because this is an E2E build (D-007)", async ({ page }) => {
    await signUpAndAwaken(page);
    await expect(page.locator("canvas")).toHaveCount(1);

    // Playwright's webServer builds with NEXT_PUBLIC_E2E=1. An ordinary build
    // compiles the gate away entirely — src/game/debugHandle.test.ts covers that
    // direction, which cannot be observed from inside this build.
    await expect
      .poll(
        async () =>
          page.evaluate(() => typeof (window as unknown as { __questcraft?: unknown }).__questcraft),
        { timeout: 30_000 },
      )
      .toBe("object");
  });

  test("reaches the Hub scene with the player spawned on the map", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    await openHub(page);
    const state = await probe(page);

    expect(state).not.toBeNull();
    expect(state!.x).toBeGreaterThan(0);
    expect(state!.y).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test("walks on WASD and arrow keys, and animates while walking", async ({ page }) => {
    await openHub(page);
    const start = await probe(page);

    await hold(page, "KeyD", 600);
    const afterRight = await probe(page);
    expect(afterRight!.x, "D should move right").toBeGreaterThan(start!.x);

    await hold(page, "ArrowLeft", 600);
    const afterLeft = await probe(page);
    expect(afterLeft!.x, "ArrowLeft should move back left").toBeLessThan(afterRight!.x);

    await hold(page, "KeyS", 400);
    const afterDown = await probe(page);
    expect(afterDown!.y, "S should move down").toBeGreaterThan(afterLeft!.y);

    // The walk animation for the facing direction should have been playing.
    expect(afterDown!.anim).toBe("player-walk-down");
  });

  test("keeps the camera scroll on whole pixels while following", async ({ page }) => {
    await openHub(page);
    await hold(page, "KeyD", 500);

    const state = await probe(page);
    // Fractional scroll shears tilemaps; the scene snaps it every frame.
    expect(Number.isInteger(state!.scrollX), `scrollX ${state!.scrollX}`).toBe(true);
    expect(Number.isInteger(state!.scrollY), `scrollY ${state!.scrollY}`).toBe(true);
  });

  test("stops the player at a solid object", async ({ page }) => {
    await openHub(page);
    const start = await probe(page);

    // The fountain sits directly north of the spawn point. Unobstructed, 1.5s of
    // walking covers ~105px; the collider must stop the player after ~40px.
    await hold(page, "KeyW", 1500);
    const state = await probe(page);

    expect(state!.y, "player should have walked north").toBeLessThan(start!.y);
    expect(state!.y, "fountain must block the player").toBeGreaterThan(start!.y - 80);
  });

  test("keeps the player inside the map at the western edge", async ({ page }) => {
    await openHub(page);

    // 6s at 70px/s would travel 420px from x=328, i.e. off the map; the edge
    // collider and world bounds must stop the player inside it.
    await hold(page, "KeyA", 6000);
    const state = await probe(page);

    expect(state!.x, "player must not leave the map").toBeGreaterThan(0);
    expect(state!.x, "player should be stopped at the western edge").toBeLessThan(48);
  });

  test("keeps the town alive with ambient animation and a patrolling villager", async ({ page }) => {
    await openHub(page);

    const sample = async () =>
      page.evaluate(() => {
        const game = (window as unknown as { __questcraft?: { game: unknown } }).__questcraft?.game as {
          scene: { keys: Record<string, { children: { list: unknown[] } }> };
        };
        const hub = game.scene.keys.Hub;
        if (!hub) return [];
        return hub.children.list
          .filter((child): child is { type: string } => (child as { type?: string }).type === "Sprite")
          .map((child) => {
            const sprite = child as unknown as {
              texture: { key: string };
              x: number;
              y: number;
              anims?: { currentAnim?: { key: string } | null };
            };
            return {
              key: sprite.texture.key,
              x: Math.round(sprite.x),
              y: Math.round(sprite.y),
              anim: sprite.anims?.currentAnim?.key ?? null,
            };
          });
      });

    const before = await sample();
    await page.waitForTimeout(1200);
    const after = await sample();

    // A static room with one sprite in it reads as a menu, not a town.
    expect(before.some((sprite) => sprite.key === "water-ripples" && sprite.anim)).toBe(true);
    expect(before.some((sprite) => sprite.key === "flag" && sprite.anim)).toBe(true);

    const villagerBefore = before.find((sprite) => sprite.key === "villager");
    const villagerAfter = after.find((sprite) => sprite.key === "villager");
    expect(villagerBefore, "a villager should be patrolling").toBeDefined();
    expect(
      villagerBefore!.x !== villagerAfter!.x || villagerBefore!.y !== villagerAfter!.y,
      "the villager should have moved along its patrol",
    ).toBe(true);
  });
});
