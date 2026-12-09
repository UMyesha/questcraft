import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { levelFromXp } from "@/domain/xp/curve";
import { rankFromXp } from "@/domain/xp/mastery";
import { buildWorldSnapshot } from "@/server/snapshot";
import { createCharacter, createTinyCampaign, createUser, db, resetDatabase } from "./helpers";

/**
 * The snapshot adapter: the database supplies facts, src/domain supplies rules.
 * Each assertion here compares the snapshot against the DOMAIN function rather
 * than against a hand-computed number, so a second engine cannot creep in.
 */
describe("buildWorldSnapshot", () => {
  beforeEach(resetDatabase);
  afterAll(async () => {
    await resetDatabase();
    await db.$disconnect();
  });

  const world = async (totalXp = 0) => {
    const user = await createUser();
    const character = await createCharacter(user.id, { totalXp });
    const campaign = await createTinyCampaign(character.id);
    return { userId: user.id, characterId: character.id, campaign };
  };

  it("matches the Phase 2 WorldSnapshot shape", async () => {
    const { userId } = await world();
    const snapshot = await buildWorldSnapshot(userId);

    expect(snapshot).not.toBeNull();
    expect(Object.keys(snapshot!).sort()).toEqual([
      "campaign",
      "character",
      "mastery",
      "quests",
      "regions",
      // Phase 6 (D-021): the world revision that orders snapshots and patches.
      "revision",
      "skills",
      "unlockedRegionIds",
      "unlockedSkillIds",
    ]);
    expect(Object.keys(snapshot!.character).sort()).toEqual([
      "hubTileX",
      "hubTileY",
      "id",
      "level",
      "name",
      "totalXp",
      "trackedQuestId",
    ]);
  });

  it("includes the real campaign graph", async () => {
    const { userId } = await world();
    const snapshot = await buildWorldSnapshot(userId);

    expect(snapshot?.campaign).toMatchObject({ title: "Test Path", status: "ACTIVE" });
    expect(snapshot?.quests).toHaveLength(3);
  });

  it("derives availability from the prerequisite graph, not from a column", async () => {
    const { userId, campaign } = await world();
    const snapshot = await buildWorldSnapshot(userId);

    const byId = new Map(snapshot!.quests.map((quest) => [quest.questId, quest]));
    expect(byId.get(campaign.questIds.root)?.displayState).toBe("READY");
    expect(byId.get(campaign.questIds.gated)?.displayState).toBe("SEALED");
    expect(byId.get(campaign.questIds.gated)?.availability.kind).toBe("LOCKED");
  });

  it("carries readable lock reasons naming the blocking quest", async () => {
    const { userId, campaign } = await world();
    const snapshot = await buildWorldSnapshot(userId);
    const gated = snapshot!.quests.find((quest) => quest.questId === campaign.questIds.gated);

    expect(gated?.availability).toEqual({
      kind: "LOCKED",
      unmet: [{ kind: "QUEST", questId: campaign.questIds.root, title: "Root Quest" }],
    });
  });

  it("re-derives availability after a quest is completed", async () => {
    const { userId, characterId, campaign } = await world();
    await db.questProgress.create({
      data: {
        characterId,
        questId: campaign.questIds.root,
        status: "COMPLETED",
        completedAt: new Date(),
      },
    });

    const snapshot = await buildWorldSnapshot(userId);
    const byId = new Map(snapshot!.quests.map((quest) => [quest.questId, quest]));
    expect(byId.get(campaign.questIds.root)?.displayState).toBe("CLEARED");
    expect(byId.get(campaign.questIds.gated)?.displayState).toBe("READY");
    expect(byId.get(campaign.questIds.orGated)?.displayState).toBe("READY");
  });

  it("reports progress states straight through, with NOT_STARTED as null", async () => {
    const { userId, characterId, campaign } = await world();
    await db.questProgress.create({
      data: { characterId, questId: campaign.questIds.root, status: "IN_PROGRESS" },
    });

    const snapshot = await buildWorldSnapshot(userId);
    const byId = new Map(snapshot!.quests.map((quest) => [quest.questId, quest]));
    expect(byId.get(campaign.questIds.root)?.progress).toBe("IN_PROGRESS");
    expect(byId.get(campaign.questIds.gated)?.progress).toBeNull();
  });

  it("takes the character level from the domain curve", async () => {
    const { userId } = await world(450);
    const snapshot = await buildWorldSnapshot(userId);

    expect(snapshot?.character.totalXp).toBe(450);
    expect(snapshot?.character.level).toBe(levelFromXp(450).level);
  });

  it("takes mastery ranks from the domain thresholds", async () => {
    const { userId, characterId, campaign } = await world();
    await db.skillMastery.create({ data: { characterId, skillId: campaign.skillId, xp: 950 } });

    const snapshot = await buildWorldSnapshot(userId);
    expect(snapshot?.mastery).toEqual([{ skillId: campaign.skillId, xp: 950, rank: rankFromXp(950) }]);
    expect(snapshot?.unlockedSkillIds).toEqual([campaign.skillId]);
  });

  it("names regions and skills so overlays never render raw ids", async () => {
    const { userId, campaign } = await world();
    const snapshot = await buildWorldSnapshot(userId);

    expect(snapshot?.regions).toEqual([
      { id: expect.any(String), title: "Starting Meadow", orderIndex: 0, unlocked: true },
    ]);
    expect(snapshot?.skills).toEqual([
      { id: campaign.skillId, name: "Focus", tier: 0, unlocked: true },
    ]);
  });

  it("labels boss trials and the region each quest belongs to", async () => {
    const { userId } = await world();
    const snapshot = await buildWorldSnapshot(userId);

    expect(snapshot?.quests.every((quest) => quest.kind === "STANDARD")).toBe(true);
    const regionIds = new Set(snapshot?.regions.map((region) => region.id));
    expect(snapshot?.quests.every((quest) => regionIds.has(quest.regionId))).toBe(true);
  });

  it("includes the persisted hub position", async () => {
    const { userId, characterId } = await world();
    await db.character.update({ where: { id: characterId }, data: { hubTileX: 7, hubTileY: 9 } });

    const snapshot = await buildWorldSnapshot(userId);
    expect([snapshot?.character.hubTileX, snapshot?.character.hubTileY]).toEqual([7, 9]);
  });

  it("returns an empty world for a character with no campaign", async () => {
    const user = await createUser();
    await createCharacter(user.id);

    const snapshot = await buildWorldSnapshot(user.id);
    expect(snapshot?.campaign).toBeNull();
    expect(snapshot?.quests).toEqual([]);
    expect(snapshot?.unlockedRegionIds).toEqual([]);
  });

  it("ignores campaigns that are no longer ACTIVE", async () => {
    const { userId, campaign } = await world();
    await db.campaign.update({ where: { id: campaign.campaignId }, data: { status: "ARCHIVED" } });

    const snapshot = await buildWorldSnapshot(userId);
    expect(snapshot?.campaign).toBeNull();
  });

  it("never exposes credential material", async () => {
    const { userId } = await world();
    const snapshot = await buildWorldSnapshot(userId);
    expect(JSON.stringify(snapshot)).not.toMatch(/passwordHash|\$2[aby]\$/);
  });
});
