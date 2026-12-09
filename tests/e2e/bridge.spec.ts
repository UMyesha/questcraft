import { expect, test, type Page } from "@playwright/test";
import { hold, hubState, signUpAndAwaken, teleport, waitForHub } from "./helpers";

/**
 * The bridge, end to end: walk up to something, see an in-world prompt, press E,
 * get the right overlay, close it, and keep playing.
 *
 * These use a freshly signed-up character, which has no campaign until it forges
 * one — so the overlays render their empty states here, and the Guild Master
 * offers the forge (forge.spec.ts drives it). questlog.spec.ts covers the
 * same overlays against the seeded fixture campaign.
 */

/** Mirrors the `interactables` object layer in public/game/maps/hub.tmj. */
const INTERACTABLES = [
  {
    name: "Quest Board",
    tileX: 16,
    tileY: 13,
    prompt: "Read the Quest Board",
    title: "Quest Board",
    panel: "quest-log",
  },
  {
    name: "Guild Master",
    tileX: 8,
    tileY: 7,
    prompt: "Speak to the Guild Master",
    title: "The Guild Master",
    panel: "campaign-status",
    // Phase 6: with no campaign, the Guild Master offers the forge (COMMISSION).
    controls: 2,
  },
  {
    name: "Academy door",
    tileX: 20,
    tileY: 6,
    prompt: "Enter the Academy",
    title: "The Academy",
    panel: "skills-panel",
  },
  {
    name: "Workshop door",
    tileX: 31,
    tileY: 7,
    prompt: "Enter the Workshop",
    title: "The Workshop",
    panel: "boss-trials",
  },
  {
    name: "Character Mirror",
    tileX: 10,
    tileY: 24,
    prompt: "Look into the Mirror",
    title: "Character",
    panel: "character-sheet",
  },
] as const;

async function enterTown(page: Page): Promise<void> {
  await signUpAndAwaken(page);
  await expect(page.locator("canvas")).toHaveCount(1);
  await waitForHub(page);
}

/** Focuses a text field that is NOT inside the game container, as an overlay form is. */
async function typeIntoLooseField(page: Page, text: string): Promise<string> {
  await page.evaluate(() => {
    const field = document.createElement("textarea");
    field.id = "e2e-loose-field";
    field.style.cssText = "position:fixed;top:0;right:0;z-index:9999;width:120px";
    document.body.append(field);
    field.focus();
  });
  await page.keyboard.type(text, { delay: 30 });
  const value = await page.inputValue("#e2e-loose-field");
  await page.evaluate(() => document.getElementById("e2e-loose-field")?.remove());
  return value;
}

test.describe("The bridge", () => {
  test("every interactable prompts in-world and opens its own overlay", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await enterTown(page);

    for (const spot of INTERACTABLES) {
      await teleport(page, spot.tileX, spot.tileY);

      await expect
        .poll(async () => (await hubState(page))?.promptText ?? "", { timeout: 5_000 })
        .toBe(spot.prompt);

      const focused = await hubState(page);
      expect(focused!.promptKeyVisible, `${spot.name}: [E] glyph`).toBe(true);

      // The prompt is drawn by UIScene on the same pixel grid as the world. If it
      // were a DOM tooltip its text would be findable in the document.
      await expect(page.getByText(spot.prompt), `${spot.name}: prompt must not be DOM`).toHaveCount(0);

      await page.keyboard.press("KeyE");

      const dialog = page.getByRole("dialog", { name: spot.title });
      await expect(dialog, `${spot.name}: overlay`).toBeVisible();
      await expect(page.getByTestId(spot.panel), `${spot.name}: panel`).toBeVisible();
      // Read-only overlays have CLOSE as their only control; the forge adds one.
      await expect(dialog.locator("button")).toHaveCount("controls" in spot ? spot.controls : 1);

      const open = await hubState(page);
      expect(open!.keyboardEnabled, `${spot.name}: keyboard released`).toBe(false);
      expect(open!.promptBarVisible, `${spot.name}: prompt hidden behind overlay`).toBe(false);

      await page.keyboard.press("Escape");
      await expect(dialog, `${spot.name}: overlay closed`).toHaveCount(0);

      const closed = await hubState(page);
      expect(closed!.keyboardEnabled, `${spot.name}: keyboard restored`).toBe(true);
      expect(closed!.promptBarVisible, `${spot.name}: prompt restored`).toBe(true);
    }

    expect(errors).toEqual([]);
  });

  test("closing an overlay hands movement straight back", async ({ page }) => {
    await enterTown(page);
    await teleport(page, 16, 13);

    await page.keyboard.press("KeyE");
    await expect(page.getByRole("dialog")).toBeVisible();
    const frozen = await hubState(page);

    // Keys pressed behind the overlay must neither move nor accumulate.
    await hold(page, "KeyD", 500);
    await hold(page, "KeyS", 400);
    const stillFrozen = await hubState(page);
    expect(stillFrozen!.x, "x must not drift while an overlay is open").toBe(frozen!.x);
    expect(stillFrozen!.y, "y must not drift while an overlay is open").toBe(frozen!.y);
    await expect(page.getByRole("dialog")).toHaveCount(1);

    await page.getByRole("button", { name: "CLOSE" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // No click on the canvas here: closing the overlay must return the focus to
    // the game container by itself, or the character is stuck.
    await hold(page, "KeyD", 500);
    const moving = await hubState(page);
    expect(moving!.x, "the player should walk again after closing").toBeGreaterThan(frozen!.x);
  });

  test("E opens exactly one overlay, however it is pressed", async ({ page }) => {
    await enterTown(page);
    await teleport(page, 8, 7);

    // Held down long enough for the OS to auto-repeat: still one overlay.
    await hold(page, "KeyE", 600);
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // And a tap short enough to begin and end inside a single frame.
    await page.keyboard.press("KeyE");
    await expect(page.getByRole("dialog")).toHaveCount(1);

    await page.keyboard.press("KeyE");
    await page.keyboard.press("KeyE");
    await expect(page.getByRole("dialog")).toHaveCount(1);

    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // Exactly one restore: a doubled ui:modal-closed would leave stuck keys.
    expect((await hubState(page))!.keyboardEnabled).toBe(true);
  });

  test("typing W, A, S, D, arrows and E into a text field never touches the character", async ({
    page,
  }) => {
    await enterTown(page);
    await teleport(page, 16, 13);
    const before = await hubState(page);

    // With no overlay open, the game is live — but its keyboard is bound to the
    // game container, so a focused field elsewhere on the page owns the keys.
    const typed = await typeIntoLooseField(page, "wasde");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowUp");

    expect(typed, "the field must receive the characters intact").toBe("wasde");
    const after = await hubState(page);
    expect(after!.x, "typing must not move the character").toBe(before!.x);
    expect(after!.y, "typing must not move the character").toBe(before!.y);
    await expect(page.getByRole("dialog"), "typing E must not interact").toHaveCount(0);

    // And again with an overlay open, which is where Phase 5's forms will live.
    await page.locator("canvas").click({ position: { x: 8, y: 8 } });
    await page.keyboard.press("KeyE");
    await expect(page.getByRole("dialog")).toBeVisible();

    const typedBehindOverlay = await typeIntoLooseField(page, "wasde");
    expect(typedBehindOverlay).toBe("wasde");
    const stillThere = await hubState(page);
    expect(stillThere!.x).toBe(before!.x);
    expect(stillThere!.y).toBe(before!.y);
    await expect(page.getByRole("dialog")).toHaveCount(1);
  });

  test("draws the HUD inside the canvas, not in the DOM", async ({ page }) => {
    await enterTown(page);

    const state = await hubState(page);
    // A level-1 character with no campaign: the HUD still reflects the snapshot.
    expect(state!.levelText).toBe("LV 1");
    expect(state!.trackedText).toBe("");

    // Nothing but the stage and the canvas: no DOM HUD, no DOM prompt.
    await expect(page.locator(".qc-stage > *")).toHaveCount(1);
    await expect(page.locator("canvas")).toHaveCount(1);
    await expect(page.getByText("LV 1")).toHaveCount(0);
  });

  test("remembers where you stood, and spawns you there after a reload", async ({ page }) => {
    await enterTown(page);

    // Walk, rather than teleport: this has to go through the throttled
    // game:player-moved events and the debounced write.
    await hold(page, "KeyD", 900);
    const walked = await hubState(page);
    expect(walked!.x, "the player should have moved east").toBeGreaterThan(0);

    // The bridge debounces position writes by 5s, deliberately — this waits for a
    // real write rather than reaching into the client.
    await page.waitForTimeout(6_000);
    await page.reload();
    await waitForHub(page);

    const respawned = await hubState(page);
    const tileOf = (value: number) => Math.floor(value / 16);
    expect(tileOf(respawned!.x), "spawn tile X should be the persisted one").toBe(tileOf(walked!.x));
    expect(tileOf(respawned!.y), "spawn tile Y should be the persisted one").toBe(tileOf(walked!.y));
  });
});
