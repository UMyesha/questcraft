import { expect, test, type Page } from "@playwright/test";
import { db, expectNoQuestError, hubState, ledgerOf, openQuestBoard, signUpAndAwaken, teleport, waitForHub } from "./helpers";

/**
 * The forge, end to end, in the default TEMPLATE mode: no LLM key, no network
 * beyond the app itself. A fresh account walks to the Guild Master, names an
 * ambition, watches the Guild work, and returns to a town with playable quests.
 *
 * Where the question is "what exists now?", the answer comes from the database:
 * the screen only shows what the server told it.
 */

const GUILD_MASTER = { tileX: 8, tileY: 7 } as const;
const AMBITION = "I want to learn bass guitar";

async function arrive(page: Page): Promise<{ email: string; userId: string; characterId: string }> {
  const email = await signUpAndAwaken(page);
  await expect(page.locator("canvas")).toHaveCount(1);
  await waitForHub(page);
  const character = await db.character.findFirstOrThrow({ where: { user: { email } }, select: { id: true, userId: true } });
  return { email, userId: character.userId, characterId: character.id };
}

async function speakToGuildMaster(page: Page): Promise<void> {
  await teleport(page, GUILD_MASTER.tileX, GUILD_MASTER.tileY);
  await expect.poll(async () => (await hubState(page))?.promptKeyVisible ?? false).toBe(true);
  await page.keyboard.press("KeyE");
  await expect(page.getByRole("dialog", { name: "The Guild Master" })).toBeVisible();
}

async function commission(page: Page, ambition = AMBITION): Promise<void> {
  const field = page.getByTestId("forge-input");
  await expect(field).toBeFocused();
  await page.keyboard.type(ambition);
  await page.getByTestId("forge-submit").click();
}

const generationsOf = (userId: string) => db.campaignGeneration.findMany({ where: { userId }, include: { attempts: true } });

test.describe("the forge", () => {
  test("a fresh adventurer forges a campaign and completes its first quest", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const { userId, characterId } = await arrive(page);

    await speakToGuildMaster(page);
    const panel = page.getByTestId("forge-panel");
    await expect(panel).toHaveAttribute("data-phase", "idle");
    await expect(page.getByTestId("forge-greeting")).toContainText("Name your ambition");

    // Keyboard isolation: movement keys and E land in the field, not the game.
    const before = await hubState(page);
    await commission(page, `${AMBITION} wasd e`);
    const during = await hubState(page);
    expect(during!.keyboardEnabled).toBe(false);
    expect({ x: during!.x, y: during!.y }).toEqual({ x: before!.x, y: before!.y });

    // The Guild at work: stages appear in order, and the draft is labelled unsealed.
    await expect(panel).toHaveAttribute("data-phase", "forging");
    await expect(page.locator("img.qc-forge__quill")).toBeVisible();
    await expect(page.getByTestId("forge-reveal")).toBeVisible({ timeout: 30_000 });
    const stages = await page.getByTestId("forge-stage").evaluateAll((items) => items.map((item) => item.getAttribute("data-stage")));
    expect(stages).toEqual(["CLASSIFYING", "DRAFTING", "VALIDATING"]);
    await expect(page.getByTestId("forge-title")).toHaveText("The Bass Guitar Ballad");
    await expect(page.getByTestId("forge-fallback")).toHaveCount(0);
    await expect(page.getByTestId("forge-return")).toBeFocused();

    // Committed before DONE was shown; generating granted nothing.
    const [generation] = await generationsOf(userId);
    expect(generation).toMatchObject({ status: "READY", source: "TEMPLATE", stage: "DONE" });
    expect(await ledgerOf(characterId)).toMatchObject({ rows: 0, totalXp: 0 });

    // Back to town with the new world in hand, without a reload.
    await page.getByTestId("forge-return").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const probe = page.getByTestId("world-snapshot");
    await expect(probe).toHaveAttribute("data-campaign-status", "ACTIVE");
    await expect(probe).toHaveAttribute("data-campaign-title", "The Bass Guitar Ballad");
    await expect(probe).toHaveAttribute("data-quest-count", "13");
    await expect.poll(async () => (await hubState(page))?.keyboardEnabled).toBe(true);

    // The Quest Board offers the generated campaign; turn in a root quest.
    await openQuestBoard(page);
    const ready = page.locator('li[data-state="READY"]').first();
    const questId = (await ready.getAttribute("data-quest-id"))!;
    await page.getByTestId(`accept-${questId}`).click();
    await expect(page.locator(`li[data-quest-id="${questId}"]`)).toHaveAttribute("data-state", "ACCEPTED", { timeout: 15_000 });
    const boxes = page.getByTestId(`criterion-${questId}`);
    for (let index = 0; index < (await boxes.count()); index++) await boxes.nth(index).check();
    await page.getByTestId(`complete-${questId}`).click();
    // The board gives way to the celebration banner, as for any campaign.
    await expect(page.getByTestId("celebration")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("celebration-xp")).toHaveText(/^\+\d+ XP$/);
    await expectNoQuestError(page);
    await expect.poll(async () => (await ledgerOf(characterId)).totalXp).toBeGreaterThan(0);
    const progress = await db.questProgress.findFirstOrThrow({ where: { characterId, questId } });
    expect(progress.status).toBe("COMPLETED");

    expect(errors).toEqual([]);
  });

  test("an ACTIVE campaign blocks a new forge, in the dialogue and at the API", async ({ page }) => {
    await arrive(page);
    await speakToGuildMaster(page);
    await commission(page);
    await expect(page.getByTestId("forge-reveal")).toBeVisible({ timeout: 30_000 });
    await page.getByTestId("forge-return").click();

    await speakToGuildMaster(page);
    await expect(page.getByTestId("campaign-title")).toHaveText("The Bass Guitar Ballad");
    await expect(page.getByTestId("forge-input")).toHaveCount(0);

    const refusal = await page.evaluate(async () => {
      const response = await fetch("/api/campaigns/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ goal: "learn the piano", requestId: "e2e-blocked-0001" }),
      });
      return { status: response.status, body: await response.json() };
    });
    expect(refusal).toEqual({ status: 409, body: expect.objectContaining({ code: "E_CAMPAIGN_ACTIVE" }) });
  });

  test("a double submission is one generation, charged once", async ({ page }) => {
    const { userId } = await arrive(page);
    await speakToGuildMaster(page);
    await page.getByTestId("forge-input").fill(AMBITION);
    await page.getByTestId("forge-submit").dblclick();
    await expect(page.getByTestId("forge-reveal")).toBeVisible({ timeout: 30_000 });

    // The same requestId sent again is a replay, not a second charge.
    const replays = await page.evaluate(async () => {
      const send = () =>
        fetch("/api/campaigns/generate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ goal: "learn the piano", requestId: "e2e-replayed-0001" }),
        }).then((r) => r.status);
      return Promise.all([send(), send()]);
    });
    expect(replays).toEqual([409, 409]);
    expect(await generationsOf(userId)).toHaveLength(1);
    expect(await db.campaign.count({ where: { character: { userId } } })).toBe(1);
  });

  test("a dropped connection does not stop the forge, and the dialogue recovers it", async ({ page }) => {
    const { userId } = await arrive(page);

    // Start a forge and hang up as soon as it is accepted.
    const generationId = await page.evaluate(async () => {
      const controller = new AbortController();
      const response = await fetch("/api/campaigns/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ goal: "learn conversational Spanish", requestId: "e2e-dropped-0001" }),
        signal: controller.signal,
      });
      const reader = response.body!.getReader();
      const { value } = await reader.read();
      controller.abort();
      const match = /"generationId":"([^"]+)"/.exec(new TextDecoder().decode(value));
      return match?.[1] ?? null;
    });
    expect(generationId).not.toBeNull();

    // Reopening the Guild Master while it runs picks it up; the end is the same.
    await speakToGuildMaster(page);
    await expect(page.getByTestId("forge-title").or(page.getByTestId("campaign-title"))).toBeVisible({ timeout: 30_000 });

    const status = await page.evaluate(async (id) => (await fetch(`/api/campaigns/generation/${id}`)).json(), generationId);
    expect(status).toMatchObject({ id: generationId, status: "READY", source: "TEMPLATE", campaignTitle: expect.stringMatching(/Spanish/) });
    expect(await generationsOf(userId)).toHaveLength(1);
  });

  test("a reload mid-forge resumes from the server, never re-submits", async ({ page }) => {
    const { userId } = await arrive(page);
    await speakToGuildMaster(page);
    await commission(page, "I want to write a fantasy novel");
    await expect(page.getByTestId("forge-stage").first()).toBeVisible();

    await page.reload();
    await waitForHub(page);
    await speakToGuildMaster(page);
    // Either still forging (resumed from /latest) or already sealed: never a fresh form.
    await expect(page.getByTestId("forge-title").or(page.getByTestId("campaign-title"))).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("forge-input")).toHaveCount(0);
    const generations = await generationsOf(userId);
    expect(generations).toHaveLength(1);
    expect(generations[0]).toMatchObject({ status: "READY", source: "TEMPLATE" });
  });

  test("status is private to its owner", async ({ page, browser }) => {
    await arrive(page);
    await speakToGuildMaster(page);
    await commission(page);
    await expect(page.getByTestId("forge-reveal")).toBeVisible({ timeout: 30_000 });
    const mine = await page.evaluate(async () => (await (await fetch("/api/campaigns/generation/latest")).json()) as { generation: { id: string } });

    const stranger = await browser.newPage();
    await signUpAndAwaken(stranger, "Stranger");
    const peek = await stranger.evaluate(async (id) => (await fetch(`/api/campaigns/generation/${id}`)).status, mine.generation.id);
    expect(peek).toBe(404);
    await stranger.close();
  });
});
