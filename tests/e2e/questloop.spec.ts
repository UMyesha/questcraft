import { expect, test, type Page } from "@playwright/test";
import {
  enterHubWithCampaign,
  expectNoQuestError,
  hold,
  hubState,
  ledgerOf,
  openQuestBoard,
  waitForHub,
  type QuestLoopCampaign,
} from "./helpers";

/**
 * The quest loop in a real browser: walk to the board, accept, do the work,
 * turn it in, watch the payoff, and find the next door open.
 *
 * Each test gets its own account and its own campaign, because these mutate the
 * world. Where the question is "how many times was this awarded?", the
 * assertion goes to the database rather than to the screen — the screen can
 * only show what it was told, and the ledger is the authority.
 */

/*
 * Sequential within this file, deliberately.
 *
 * Every mutation here is a Serializable transaction, and Serializable Snapshot
 * Isolation takes predicate locks on INDEX PAGES. Against a nearly-empty
 * database every row of QuestProgress and SkillMastery shares one index page,
 * so ten simultaneous quest loops abort one another with 40001 even though they
 * touch different characters entirely — and ten at once exhausts the frozen
 * three-attempt retry budget. That is an artefact of table size, not a defect:
 * it fades as the pages fill, and docker-compose raises the predicate-lock
 * budget to reduce it further.
 *
 * Concurrency correctness is proved where it belongs, in
 * tests/integration/concurrency.int.test.ts, which races real completions and
 * recovers from a real 40001. This suite's job is the browser flow, so it runs
 * its tests one at a time rather than being a load test by accident. The rest
 * of the E2E suite stays fully parallel.
 */
test.describe.configure({ mode: "default" });

const ROOT_XP = 60;
const ROOT_LEDGER_ROWS = 3; // one character row plus one per trained skill

let world: QuestLoopCampaign;
let characterId: string;

async function arrive(page: Page): Promise<void> {
  const session = await enterHubWithCampaign(page);
  world = session.world;
  characterId = session.characterId;
}

/**
 * Accepts a quest and waits for the board to show it accepted.
 *
 * If it does not, the Guild's own refusal is reported rather than a bare
 * attribute timeout — the refusal is the thing worth reading.
 */
async function accept(page: Page, questId: string): Promise<void> {
  await page.getByTestId(`accept-${questId}`).click();
  try {
    await expect(page.locator(`li[data-quest-id="${questId}"]`)).toHaveAttribute(
      "data-state",
      "ACCEPTED",
      { timeout: 15_000 },
    );
  } catch (failure) {
    await expectNoQuestError(page);
    throw failure;
  }
  // The checklist arrives with the re-render, not with the click.
  await expect(page.getByTestId(`criteria-${questId}`)).toBeVisible();
}

const acceptRoot = (page: Page) => accept(page, world.questIds.root);

/** Ticks every box the quest asks for. */
async function attestAll(page: Page, questId: string): Promise<void> {
  const boxes = page.getByTestId(`criterion-${questId}`);
  const count = await boxes.count();
  expect(count).toBeGreaterThan(0);
  for (let index = 0; index < count; index++) await boxes.nth(index).check();
}

test.describe("the quest loop", () => {
  test("accepts a READY quest and tracks it in the HUD", async ({ page }) => {
    await arrive(page);
    await openQuestBoard(page);

    const row = page.locator(`li[data-quest-id="${world.questIds.root}"]`);
    await expect(row).toHaveAttribute("data-state", "READY");
    // A sealed quest offers nothing, whatever the player clicks.
    await expect(page.getByTestId(`accept-${world.questIds.second}`)).toHaveCount(0);

    await acceptRoot(page);
    await expect(row).toHaveAttribute("data-tracked", "true");
    await expect(row).toContainText("TRACKED");

    // Accepting awards nothing — it is not progression.
    expect(await ledgerOf(characterId)).toMatchObject({ rows: 0, totalXp: 0 });

    // The HUD is drawn by UIScene, so this reads the canvas, not the DOM.
    await page.keyboard.press("Escape");
    await expect.poll(async () => (await hubState(page))?.trackedText).toBe("ROOT QUEST");
  });

  test("keeps the progress and the tracked quest across a reload", async ({ page }) => {
    await arrive(page);
    await openQuestBoard(page);
    await acceptRoot(page);
    await page.keyboard.press("Escape");

    await page.reload();
    await waitForHub(page);

    await expect.poll(async () => (await hubState(page))?.trackedText).toBe("ROOT QUEST");
    await openQuestBoard(page);
    await expect(page.locator(`li[data-quest-id="${world.questIds.root}"]`)).toHaveAttribute(
      "data-state",
      "ACCEPTED",
    );
    // And the checklist is there to be ticked, from the snapshot.
    await expect(page.getByTestId(`criteria-${world.questIds.root}`)).toBeVisible();
  });

  test("requires every criterion before it will let the quest be turned in", async ({ page }) => {
    await arrive(page);
    await openQuestBoard(page);
    await acceptRoot(page);

    const complete = page.getByTestId(`complete-${world.questIds.root}`);
    await expect(complete).toBeDisabled();

    // One of two is not enough.
    await page.getByTestId(`criterion-${world.questIds.root}`).first().check();
    await expect(complete).toBeDisabled();

    await attestAll(page, world.questIds.root);
    await expect(complete).toBeEnabled();
    expect(await ledgerOf(characterId)).toMatchObject({ rows: 0 });
  });

  test("turns the quest in, pays off on screen, and awards exactly once", async ({ page }) => {
    await arrive(page);
    await openQuestBoard(page);
    await acceptRoot(page);
    await attestAll(page, world.questIds.root);

    const before = await hubState(page);
    await page.getByTestId(`complete-${world.questIds.root}`).click();

    // The payoff happens while the overlay is still up — the panel gives way to
    // the banner so the world, and the floating XP in it, are visible.
    const celebration = page.getByTestId("celebration");
    await expect(celebration).toBeVisible();
    await expect(page.getByTestId("celebration-xp")).toHaveText(`+${ROOT_XP} XP`);
    await expect(page.getByTestId("quest-log")).toHaveCount(0);

    // The HUD's XP bar moved, in the canvas.
    await expect
      .poll(async () => (await hubState(page))?.xpFill ?? 0, { timeout: 5_000 })
      .toBeGreaterThan(before!.xpFill);

    // And the celebration takes itself down once the last effect finishes.
    await expect(celebration).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByRole("dialog")).toHaveCount(0);

    expect(await ledgerOf(characterId)).toEqual({
      rows: ROOT_LEDGER_ROWS,
      totalXp: ROOT_XP,
      level: 1,
    });
  });

  test("double-clicking Complete awards once and celebrates once", async ({ page }) => {
    await arrive(page);
    await openQuestBoard(page);
    await acceptRoot(page);
    await attestAll(page, world.questIds.root);

    const complete = page.getByTestId(`complete-${world.questIds.root}`);
    // Two clicks as fast as the browser will deliver them.
    await complete.dblclick();

    await expect(page.getByTestId("celebration")).toBeVisible();
    // One banner, not two stacked on each other.
    await expect(page.getByTestId("celebration")).toHaveCount(1);
    await expect(page.getByTestId("celebration-xp")).toHaveText(`+${ROOT_XP} XP`);

    await expect(page.getByTestId("celebration")).toHaveCount(0, { timeout: 10_000 });

    // The database is the proof: one award, three rows, whatever the clicks did.
    expect(await ledgerOf(characterId)).toEqual({
      rows: ROOT_LEDGER_ROWS,
      totalXp: ROOT_XP,
      level: 1,
    });
  });

  test("opens the next quest, which becomes READY and acceptable", async ({ page }) => {
    await arrive(page);
    await openQuestBoard(page);
    await acceptRoot(page);
    await attestAll(page, world.questIds.root);
    await page.getByTestId(`complete-${world.questIds.root}`).click();
    await expect(page.getByTestId("celebration")).toHaveCount(0, { timeout: 10_000 });

    await openQuestBoard(page);
    const root = page.locator(`li[data-quest-id="${world.questIds.root}"]`);
    const next = page.locator(`li[data-quest-id="${world.questIds.second}"]`);

    await expect(root).toHaveAttribute("data-state", "CLEARED");
    await expect(next).toHaveAttribute("data-state", "READY");
    await expect(page.getByTestId(`accept-${world.questIds.second}`)).toBeVisible();
    // The cleared quest is terminal: nothing is offered on it any more.
    await expect(root.locator("button")).toHaveCount(0);
  });

  test("hands movement back after the payoff, with no stuck keys", async ({ page }) => {
    await arrive(page);
    await openQuestBoard(page);
    await acceptRoot(page);
    await attestAll(page, world.questIds.root);

    const frozen = await hubState(page);
    await page.getByTestId(`complete-${world.questIds.root}`).click();

    // Input stays with the game during the celebration, so the player cannot
    // wander off mid-fanfare.
    await expect(page.getByTestId("celebration")).toBeVisible();
    expect((await hubState(page))!.keyboardEnabled).toBe(false);

    await expect(page.getByTestId("celebration")).toHaveCount(0, { timeout: 10_000 });
    await expect.poll(async () => (await hubState(page))?.keyboardEnabled).toBe(true);

    // No canvas click: closing must restore the focus by itself.
    await hold(page, "KeyD", 500);
    expect((await hubState(page))!.x).toBeGreaterThan(frozen!.x);
  });

  test("abandons a quest and lets it be resumed", async ({ page }) => {
    await arrive(page);
    await openQuestBoard(page);
    await acceptRoot(page);

    const row = page.locator(`li[data-quest-id="${world.questIds.root}"]`);
    await page.getByTestId(`abandon-${world.questIds.root}`).click();
    await expect(row).toHaveAttribute("data-state", "FORSAKEN");
    // Walking away untracks it, and awards nothing either way.
    await expect(row).toHaveAttribute("data-tracked", "false");
    expect(await ledgerOf(characterId)).toMatchObject({ rows: 0, totalXp: 0 });

    await page.getByTestId(`accept-${world.questIds.root}`).click();
    await expect(row).toHaveAttribute("data-state", "ACCEPTED");
    await expect(page.getByTestId(`criteria-${world.questIds.root}`)).toBeVisible();
  });

  test("moves the tracked quest when another is chosen", async ({ page }) => {
    await arrive(page);
    await openQuestBoard(page);
    await acceptRoot(page);

    // `side` forks off root, so accepting it makes it the tracked quest.
    await attestAll(page, world.questIds.root);
    await page.getByTestId(`complete-${world.questIds.root}`).click();
    await expect(page.getByTestId("celebration")).toHaveCount(0, { timeout: 10_000 });

    await openQuestBoard(page);
    await accept(page, world.questIds.side);
    await expect(page.locator(`li[data-quest-id="${world.questIds.side}"]`)).toHaveAttribute(
      "data-tracked",
      "true",
    );

    await accept(page, world.questIds.second);
    await expect(page.locator(`li[data-quest-id="${world.questIds.second}"]`)).toHaveAttribute(
      "data-tracked",
      "true",
    );

    await page.getByTestId(`track-${world.questIds.side}`).click();
    await expect(page.locator(`li[data-quest-id="${world.questIds.side}"]`)).toHaveAttribute(
      "data-tracked",
      "true",
    );

    await page.keyboard.press("Escape");
    await expect.poll(async () => (await hubState(page))?.trackedText).toBe("SIDE QUEST");
  });

  test("shows a level-up takeover when the level changes", async ({ page }) => {
    await arrive(page);
    await openQuestBoard(page);
    await acceptRoot(page);
    await attestAll(page, world.questIds.root);
    await page.getByTestId(`complete-${world.questIds.root}`).click();
    await expect(page.getByTestId("celebration")).toHaveCount(0, { timeout: 15_000 });

    // `second` is HARD: 60 + 250 crosses the level-2 threshold at 100.
    await openQuestBoard(page);
    await accept(page, world.questIds.second);
    await attestAll(page, world.questIds.second);
    await page.getByTestId(`complete-${world.questIds.second}`).click();

    await expect(page.getByTestId("celebration-level")).toHaveText("LEVEL 2");
    await expect(page.getByTestId("celebration")).toHaveCount(0, { timeout: 15_000 });

    // The engine decided the level; the HUD only draws it.
    await expect.poll(async () => (await hubState(page))?.levelText, { timeout: 5_000 }).toBe("LV 2");
    expect(await ledgerOf(characterId)).toMatchObject({ totalXp: 310, level: 2 });
  });
});
