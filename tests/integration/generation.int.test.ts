import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { TemplateCampaignGenerator } from "@/ai/template";
import type { LlmTransport } from "@/ai/llm";
import { forge, type ForgeResult } from "@/ai/forge";
import { patchDisposition } from "@/domain/world/patch";
import type { ForgeWireEvent } from "@/lib/forgeProtocol";
import { runGeneration } from "@/server/forgeRunner";
import {
  DAILY_GENERATION_QUOTA,
  GenerationClosedError,
  GenerationError,
  STALE_GENERATION_MS,
  completeGeneration,
  getGenerationStatus,
  getLatestGeneration,
  remainingQuota,
  reserveGeneration,
} from "@/server/services/generationService";
import { acceptQuest, completeQuest } from "@/server/services/questService";
import { buildWorldSnapshot } from "@/server/snapshot";
import {
  createCharacter,
  createUser,
  db,
  expectEveryLedgerConsistent,
  expectErr,
  expectOk,
  resetDatabase,
} from "./helpers";

/**
 * Campaign generation against a real PostgreSQL: the reservation, the
 * lifecycle, the one transaction that persists a campaign, and every guard the
 * database itself holds. No provider touches the network: the template is the
 * default, and the LLM path runs through a fake transport.
 */

const ENV = { FORGE_PACE_MS: "0" } as const;
let userId: string;
let characterId: string;
let sequence = 0;
const requestId = () => `req-${Date.now()}-${++sequence}`;

beforeEach(async () => {
  await resetDatabase();
  userId = (await createUser()).id;
  characterId = (await createCharacter(userId)).id;
});

afterEach(async () => {
  await expectEveryLedgerConsistent();
});

afterAll(async () => {
  await db.$disconnect();
});

async function generate(goal = "I want to learn bass guitar", options: Parameters<typeof runGeneration>[2] = { env: ENV }) {
  const reservation = await reserveGeneration(userId, requestId(), goal);
  if (reservation.kind !== "new") throw new Error("expected a new generation");
  const events: ForgeWireEvent[] = [];
  await runGeneration({ id: reservation.generation.id, userId, goalText: goal }, (event) => events.push(event), options);
  return { generationId: reservation.generation.id, events };
}

async function forgedResult(goal: string): Promise<ForgeResult> {
  for await (const event of forge({ goal }, { primary: new TemplateCampaignGenerator() }))
    if (event.type === "validated") return event.result;
  throw new Error("no result");
}

async function criteriaOf(questId: string): Promise<string[]> {
  return (await db.quest.findUniqueOrThrow({ where: { id: questId }, select: { acceptanceCriteria: true } })).acceptanceCriteria;
}

describe("a template generation, end to end", () => {
  it("persists a playable campaign atomically, then announces DONE", async () => {
    const before = await db.character.findUniqueOrThrow({ where: { id: characterId } });
    const { generationId, events } = await generate();

    expect(events[0]).toEqual({ type: "accepted", generationId });
    const stages = events.flatMap((e) => (e.type === "stage" ? [e.stage] : []));
    expect(stages).toEqual(["CLASSIFYING", "DRAFTING", "VALIDATING"]);
    const done = events.at(-1);
    expect(done).toMatchObject({ type: "done", generationId, source: "TEMPLATE", fellBack: false, title: "The Bass Guitar Ballad" });
    expect(events.filter((e) => e.type === "done" || e.type === "failed")).toHaveLength(1);

    const row = await db.campaignGeneration.findUniqueOrThrow({ where: { id: generationId }, include: { attempts: true } });
    expect(row).toMatchObject({ status: "READY", stage: "DONE", source: "TEMPLATE", model: "template:instrument" });
    expect(row.completedAt).not.toBeNull();
    expect(row.attempts.map((a) => [a.ordinal, a.source, a.outcome])).toEqual([[0, "TEMPLATE", "ACCEPTED"]]);

    const campaign = await db.campaign.findUniqueOrThrow({
      where: { id: row.campaignId! },
      include: { regions: { orderBy: { orderIndex: "asc" }, include: { chains: { include: { quests: { include: { prereqGroups: { include: { edges: true } }, skills: true } } } } } }, skills: { include: { prereqEdges: true } } },
    });
    expect(campaign).toMatchObject({ status: "ACTIVE", source: "TEMPLATE", goalText: "I want to learn bass guitar", characterId });
    const quests = campaign.regions.flatMap((r) => r.chains.flatMap((c) => c.quests));
    expect(quests).toHaveLength(13);
    expect(campaign.skills).toHaveLength(4);
    expect(campaign.regions.map((r) => r.mapKey)).toEqual(["meadow", "coast", "citadel"]);
    expect(quests.every((q) => q.skills.length > 0)).toBe(true);
    // Region gating persisted as ordinary prerequisite groups.
    expect(quests.filter((q) => q.prereqGroups.some((g) => g.label?.startsWith("Clear the trial of"))).length).toBeGreaterThan(0);

    // Generating grants nothing, and the world moved on by exactly one revision.
    const after = await db.character.findUniqueOrThrow({ where: { id: characterId } });
    expect(after.totalXp).toBe(before.totalXp);
    expect(after.revision).toBe(before.revision + 1);
    expect(after.hubTileX).toBe(before.hubTileX);
    expect(await db.xpEntry.count({ where: { characterId } })).toBe(0);
  });

  it("produces a world whose root quests can be accepted and completed for XP", async () => {
    await generate("learn Python");
    const snapshot = (await buildWorldSnapshot(userId))!;
    expect(snapshot.campaign?.title).toBe("The Python Codex");
    const ready = snapshot.quests.filter((q) => q.displayState === "READY");
    expect(ready.length).toBeGreaterThan(0);
    // Region II is sealed behind region I's trial.
    expect(snapshot.regions.filter((r) => r.unlocked)).toHaveLength(1);

    const root = ready[0]!;
    await expectOk(acceptQuest(userId, { questId: root.questId }));
    const patch = await expectOk(completeQuest(userId, { questId: root.questId, criteriaChecked: await criteriaOf(root.questId) }));
    expect(patch.xp.gained).toBeGreaterThan(0);
    expect(patch.campaignId).toBe(snapshot.campaign!.id);
    expect(patch.revision).toBeGreaterThan(snapshot.revision);
  });

  it("keeps working when nobody is listening (the client disconnected)", async () => {
    const reservation = await reserveGeneration(userId, requestId(), "write a fantasy novel");
    await runGeneration({ id: reservation.generation.id, userId, goalText: "write a fantasy novel" }, () => {
      throw new Error("the stream is gone");
    }, { env: ENV }).catch(() => undefined);
    // emit throwing must not have prevented persistence: the route guards emit,
    // and runGeneration persisted before announcing.
    const status = await getGenerationStatus(userId, reservation.generation.id);
    expect(status?.status).toBe("READY");
  });
});

describe("the reservation", () => {
  it("refuses while a campaign is ACTIVE — no row, no quota, no generator", async () => {
    await generate();
    await expect(reserveGeneration(userId, requestId(), "learn piano")).rejects.toMatchObject({ code: "E_CAMPAIGN_ACTIVE" });
    expect(await db.campaignGeneration.count({ where: { userId } })).toBe(1);
    expect(await remainingQuota(userId)).toBe(DAILY_GENERATION_QUOTA - 1);
  });

  it("is idempotent per requestId: a repeated submission is the same generation, charged once", async () => {
    const id = requestId();
    const first = await reserveGeneration(userId, id, "learn piano");
    const second = await reserveGeneration(userId, id, "learn piano");
    expect(first.kind).toBe("new");
    expect(second).toMatchObject({ kind: "replay", generation: { id: first.generation.id } });
    expect(await db.campaignGeneration.count({ where: { userId } })).toBe(1);
  });

  it("admits exactly one of many concurrent submissions", async () => {
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => reserveGeneration(userId, requestId(), "learn piano")));
    const created = results.filter((r) => r.status === "fulfilled");
    expect(created).toHaveLength(1);
    for (const r of results.filter((r) => r.status === "rejected"))
      expect((r as PromiseRejectedResult).reason).toMatchObject({ code: "E_GENERATION_IN_PROGRESS" });
    expect(await db.campaignGeneration.count({ where: { userId, status: "PENDING" } })).toBe(1);
  });

  it("the partial unique index admits one PENDING row per user even without the lock", async () => {
    await db.campaignGeneration.create({ data: { userId, requestId: requestId(), goalText: "learn piano" } });
    await expect(db.campaignGeneration.create({ data: { userId, requestId: requestId(), goalText: "learn drums" } })).rejects.toThrow();
  });

  it("enforces the daily quota, also under concurrency, and does not charge for server-lost runs", async () => {
    const now = Date.now();
    for (let i = 0; i < DAILY_GENERATION_QUOTA - 1; i++)
      await db.campaignGeneration.create({ data: { userId, requestId: requestId(), goalText: "x", status: "FAILED", error: "E_NO_VALID_CAMPAIGN", completedAt: new Date(), createdAt: new Date(now - 1000 * (i + 1)) } });
    // Outside the window, and interrupted: neither counts.
    await db.campaignGeneration.create({ data: { userId, requestId: requestId(), goalText: "x", status: "FAILED", completedAt: new Date(), createdAt: new Date(now - 25 * 3600 * 1000) } });
    await db.campaignGeneration.create({ data: { userId, requestId: requestId(), goalText: "x", status: "FAILED", error: "E_INTERRUPTED", completedAt: new Date() } });
    expect(await remainingQuota(userId)).toBe(1);

    const racers = await Promise.allSettled(Array.from({ length: 4 }, () => reserveGeneration(userId, requestId(), "learn piano")));
    expect(racers.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const pending = await db.campaignGeneration.findFirstOrThrow({ where: { userId, status: "PENDING" } });
    await db.campaignGeneration.update({ where: { id: pending.id }, data: { status: "FAILED", error: "E_NO_VALID_CAMPAIGN", completedAt: new Date() } });
    await expect(reserveGeneration(userId, requestId(), "learn piano")).rejects.toMatchObject({ code: "E_QUOTA_EXCEEDED" });
  });

  it("refuses an account with no character", async () => {
    const lonely = await createUser();
    await expect(reserveGeneration(lonely.id, requestId(), "learn piano")).rejects.toBeInstanceOf(GenerationError);
  });
});

describe("stale recovery and terminal states", () => {
  it("sweeps a stale PENDING row lazily, and only stale PENDING rows", async () => {
    const old = new Date(Date.now() - STALE_GENERATION_MS - 60_000);
    const stale = await db.campaignGeneration.create({ data: { userId, requestId: requestId(), goalText: "learn piano", createdAt: old } });
    const status = await getGenerationStatus(userId, stale.id);
    expect(status).toMatchObject({ status: "FAILED", error: "E_INTERRUPTED" });

    // A late writer cannot resurrect it: persistence refuses a closed generation.
    const result = await forgedResult("learn piano");
    await expect(completeGeneration(stale.id, userId, "learn piano", result)).rejects.toBeInstanceOf(GenerationClosedError);
    expect(await db.campaign.count()).toBe(0);

    // A fresh PENDING and a READY row are untouched by a later sweep.
    const { generationId } = await generate();
    const fresh = await db.campaignGeneration.create({ data: { userId: (await createUser()).id, requestId: requestId(), goalText: "x" } });
    await getLatestGeneration(userId);
    expect((await db.campaignGeneration.findUniqueOrThrow({ where: { id: generationId } })).status).toBe("READY");
    expect((await db.campaignGeneration.findUniqueOrThrow({ where: { id: fresh.id } })).status).toBe("PENDING");
  });

  it("recovers status for a reconnecting client, owner-scoped", async () => {
    const { generationId } = await generate();
    expect(await getGenerationStatus(userId, generationId)).toMatchObject({ status: "READY", campaignTitle: "The Bass Guitar Ballad", fellBack: false });
    expect((await getLatestGeneration(userId))?.id).toBe(generationId);
    const stranger = await createUser();
    expect(await getGenerationStatus(stranger.id, generationId)).toBeNull();
    expect(await getLatestGeneration(stranger.id)).toBeNull();
  });

  it("rolls back every row when persistence fails part-way", async () => {
    const reservation = await reserveGeneration(userId, requestId(), "learn piano");
    const result = await forgedResult("learn piano");
    // Sabotage the write model: a skill key that does not exist fails AFTER the
    // campaign, regions, chains and skills have been inserted.
    const broken = { ...result, model: { ...result.model, quests: result.model.quests.map((q, i) => (i === 5 ? { ...q, skillKeys: ["missing-skill"] } : q)) } };
    await expect(completeGeneration(reservation.generation.id, userId, "learn piano", broken)).rejects.toThrow(/unresolved key/);
    expect(await db.campaign.count()).toBe(0);
    expect(await db.region.count()).toBe(0);
    expect((await db.campaignGeneration.findUniqueOrThrow({ where: { id: reservation.generation.id } })).status).toBe("PENDING");
    expect((await db.character.findUniqueOrThrow({ where: { id: characterId } })).revision).toBe(0);
  });

  it("refuses to persist a second ACTIVE campaign, at the service and at the database", async () => {
    const reservation = await reserveGeneration(userId, requestId(), "learn piano");
    const result = await forgedResult("learn piano");
    await completeGeneration(reservation.generation.id, userId, "learn piano", result);
    // Even a PENDING row smuggled past the reservation guard cannot add another.
    const smuggled = await db.campaignGeneration.create({ data: { userId, requestId: requestId(), goalText: "learn drums" } });
    await expect(completeGeneration(smuggled.id, userId, "learn drums", await forgedResult("learn drums"))).rejects.toMatchObject({ code: "E_CAMPAIGN_ACTIVE" });
    await expect(
      db.campaign.create({ data: { characterId, title: "Second", premise: "p", goalText: "g", goalRestatement: "g", status: "ACTIVE", source: "TEMPLATE" } }),
    ).rejects.toThrow();
  });
});

describe("provider failure", () => {
  it("falls back to the template and keeps unambiguous evidence of the failed attempt", async () => {
    const failing: LlmTransport = () => Promise.reject(new Error("503 overloaded"));
    const { generationId, events } = await generate("learn piano", { env: { ...ENV, CAMPAIGN_GENERATOR: "llm" }, transport: failing });
    expect(events.some((e) => e.type === "stage" && e.stage === "FALLBACK")).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: "done", source: "TEMPLATE", fellBack: true });
    const row = await db.campaignGeneration.findUniqueOrThrow({ where: { id: generationId }, include: { attempts: { orderBy: { ordinal: "asc" } } } });
    expect(row.status).toBe("READY");
    expect(row.source).toBe("TEMPLATE");
    expect(row.attempts.map((a) => [a.source, a.outcome])).toEqual([["LLM", "ERRORED"], ["TEMPLATE", "ACCEPTED"]]);
    expect(row.attempts[0]!.reason).not.toMatch(/overloaded/);
    expect((await getGenerationStatus(userId, generationId))?.fellBack).toBe(true);
  });

  it("records FAILED with a stable code when nothing valid can be produced", async () => {
    const broken = { source: "FIXTURE" as const, async *generate() { yield { kind: "candidate" as const, raw: { nope: true }, model: null }; } };
    const { generationId, events } = await generate("learn piano", { env: ENV, providers: { primary: broken } });
    expect(events.at(-1)).toMatchObject({ type: "failed", code: "E_NO_VALID_CAMPAIGN" });
    expect(await db.campaignGeneration.findUniqueOrThrow({ where: { id: generationId } })).toMatchObject({ status: "FAILED", error: "E_NO_VALID_CAMPAIGN" });
    expect(await db.campaign.count()).toBe(0);
  });
});

describe("campaign turnover", () => {
  it("preserves XP and the ledger, and a late patch about the old campaign is FOREIGN", async () => {
    await generate("learn Python");
    const first = (await buildWorldSnapshot(userId))!;
    const root = first.quests.find((q) => q.displayState === "READY")!;
    await expectOk(acceptQuest(userId, { questId: root.questId }));
    const oldPatch = await expectOk(completeQuest(userId, { questId: root.questId, criteriaChecked: await criteriaOf(root.questId) }));
    const xpBefore = (await db.character.findUniqueOrThrow({ where: { id: characterId } })).totalXp;
    const ledgerBefore = await db.xpEntry.count({ where: { characterId } });
    expect(xpBefore).toBeGreaterThan(0);

    // The campaign is cleared (the only forward move the trigger allows).
    await db.campaign.update({ where: { id: first.campaign!.id }, data: { status: "COMPLETED" } });
    await generate("learn piano");

    const second = (await buildWorldSnapshot(userId))!;
    expect(second.campaign?.title).toBe("The Piano Ballad");
    expect(second.character.totalXp).toBe(xpBefore);
    expect(await db.xpEntry.count({ where: { characterId } })).toBe(ledgerBefore);
    expect((await db.campaign.findUniqueOrThrow({ where: { id: first.campaign!.id } })).status).toBe("COMPLETED");
    expect(second.character.trackedQuestId).toBeNull();

    // A response from before the turnover can never be applied to the new world.
    expect(patchDisposition(second, oldPatch)).toBe("FOREIGN");
    expect(second.revision).toBeGreaterThan(oldPatch.revision);

    // Completing an old-campaign quest now awards nothing.
    const other = first.quests.find((q) => q.questId !== root.questId && q.displayState === "READY");
    if (other) {
      await expectErr(acceptQuest(userId, { questId: other.questId }));
      expect((await db.character.findUniqueOrThrow({ where: { id: characterId } })).totalXp).toBe(xpBefore);
    }
  });
});

describe("the published graph is immutable", () => {
  it("refuses updates and direct deletes, but still cascades from its owner", async () => {
    await generate("learn Python");
    const questRow = await db.quest.findFirstOrThrow();
    await expect(db.quest.update({ where: { id: questRow.id }, data: { xpReward: 99999 } })).rejects.toThrow();
    await expect(db.quest.delete({ where: { id: questRow.id } })).rejects.toThrow();
    await expect(db.prereqGroup.deleteMany({})).rejects.toThrow();
    await expect(db.skill.updateMany({ data: { name: "Hacked" } })).rejects.toThrow();

    const campaign = await db.campaign.findFirstOrThrow();
    await expect(db.campaign.update({ where: { id: campaign.id }, data: { title: "Renamed" } })).rejects.toThrow();
    await db.campaign.update({ where: { id: campaign.id }, data: { status: "COMPLETED" } });
    await expect(db.campaign.update({ where: { id: campaign.id }, data: { status: "ACTIVE" } })).rejects.toThrow();

    // Deleting the owner still removes the whole graph.
    await db.user.delete({ where: { id: userId } });
    expect(await db.quest.count()).toBe(0);
  });
});
