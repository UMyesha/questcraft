import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createCharacter, createTinyCampaign, createUser, db, resetDatabase } from "./helpers";

/**
 * These assert that PostgreSQL ITSELF rejects impossible states. The application
 * should never write them, but "should never" is not an invariant — the database
 * saying no is.
 */
describe("database invariants", () => {
  beforeEach(resetDatabase);
  afterAll(async () => {
    await resetDatabase();
    await db.$disconnect();
  });

  describe("one character per user", () => {
    it("rejects a second character for the same user", async () => {
      const user = await createUser();
      await createCharacter(user.id);
      await expect(createCharacter(user.id, { name: "Interloper" })).rejects.toThrow();
    });
  });

  describe("one ACTIVE campaign per character (partial unique index)", () => {
    it("rejects a second ACTIVE campaign", async () => {
      const user = await createUser();
      const character = await createCharacter(user.id);
      await createTinyCampaign(character.id);

      await expect(
        db.campaign.create({
          data: {
            characterId: character.id,
            title: "Second",
            premise: "p",
            goalText: "g",
            goalRestatement: "g",
            status: "ACTIVE",
            source: "FIXTURE",
          },
        }),
      ).rejects.toThrow();
    });

    it("allows further campaigns once the first is no longer ACTIVE", async () => {
      const user = await createUser();
      const character = await createCharacter(user.id);
      const campaign = await createTinyCampaign(character.id);
      await db.campaign.update({ where: { id: campaign.campaignId }, data: { status: "COMPLETED" } });

      const second = await db.campaign.create({
        data: {
          characterId: character.id,
          title: "Second",
          premise: "p",
          goalText: "g",
          goalRestatement: "g",
          status: "ACTIVE",
          source: "FIXTURE",
        },
        select: { id: true },
      });
      expect(second.id).toBeTruthy();
    });
  });

  describe("QuestProgress timestamp CHECK constraints", () => {
    const setup = async () => {
      const user = await createUser();
      const character = await createCharacter(user.id);
      const campaign = await createTinyCampaign(character.id);
      return { characterId: character.id, questId: campaign.questIds.root };
    };

    it("rejects COMPLETED without completedAt", async () => {
      const { characterId, questId } = await setup();
      await expect(
        db.questProgress.create({ data: { characterId, questId, status: "COMPLETED" } }),
      ).rejects.toThrow(/qp_completed_at_iff_completed/);
    });

    it("rejects completedAt on a quest that is not COMPLETED", async () => {
      const { characterId, questId } = await setup();
      await expect(
        db.questProgress.create({
          data: { characterId, questId, status: "IN_PROGRESS", completedAt: new Date() },
        }),
      ).rejects.toThrow(/qp_completed_at_iff_completed/);
    });

    it("rejects ABANDONED without abandonedAt", async () => {
      const { characterId, questId } = await setup();
      await expect(
        db.questProgress.create({ data: { characterId, questId, status: "ABANDONED" } }),
      ).rejects.toThrow(/qp_abandoned_at_iff_abandoned/);
    });

    it("accepts the consistent combinations", async () => {
      const { characterId, questId } = await setup();
      const row = await db.questProgress.create({
        data: { characterId, questId, status: "COMPLETED", completedAt: new Date() },
        select: { id: true },
      });
      expect(row.id).toBeTruthy();
    });

    it("allows at most one progress row per character and quest", async () => {
      const { characterId, questId } = await setup();
      await db.questProgress.create({ data: { characterId, questId, status: "IN_PROGRESS" } });
      await expect(
        db.questProgress.create({ data: { characterId, questId, status: "IN_PROGRESS" } }),
      ).rejects.toThrow();
    });
  });

  describe("XpEntry ledger CHECK constraints", () => {
    const setup = async () => {
      const user = await createUser();
      const character = await createCharacter(user.id);
      const campaign = await createTinyCampaign(character.id);
      return { characterId: character.id, skillId: campaign.skillId };
    };

    it("rejects a SKILL award with no skill", async () => {
      const { characterId } = await setup();
      await expect(
        db.xpEntry.create({
          data: {
            characterId,
            target: "SKILL",
            amount: 60,
            reason: "QUEST_COMPLETED",
            sourceType: "QUEST",
            sourceId: "q",
            idempotencyKey: "k1",
          },
        }),
      ).rejects.toThrow(/xp_skill_iff_skill_target/);
    });

    it("rejects a CHARACTER award that names a skill", async () => {
      const { characterId, skillId } = await setup();
      await expect(
        db.xpEntry.create({
          data: {
            characterId,
            target: "CHARACTER",
            skillId,
            amount: 60,
            reason: "QUEST_COMPLETED",
            sourceType: "QUEST",
            sourceId: "q",
            idempotencyKey: "k2",
          },
        }),
      ).rejects.toThrow(/xp_skill_iff_skill_target/);
    });

    it("rejects negative XP unless it is a CORRECTION", async () => {
      const { characterId } = await setup();
      await expect(
        db.xpEntry.create({
          data: {
            characterId,
            target: "CHARACTER",
            amount: -60,
            reason: "QUEST_COMPLETED",
            sourceType: "QUEST",
            sourceId: "q",
            idempotencyKey: "k3",
          },
        }),
      ).rejects.toThrow(/xp_nonneg_unless_correction/);
    });

    it("permits a negative CORRECTION", async () => {
      const { characterId } = await setup();
      const row = await db.xpEntry.create({
        data: {
          characterId,
          target: "CHARACTER",
          amount: -60,
          reason: "CORRECTION",
          sourceType: "ADMIN",
          sourceId: "fix",
          idempotencyKey: "k4",
        },
        select: { id: true },
      });
      expect(row.id).toBeTruthy();
    });

    it("enforces idempotency keys per character", async () => {
      const { characterId } = await setup();
      const award = {
        characterId,
        target: "CHARACTER" as const,
        amount: 120,
        reason: "QUEST_COMPLETED" as const,
        sourceType: "QUEST",
        sourceId: "q",
        idempotencyKey: "same-key",
      };
      await db.xpEntry.create({ data: award });
      // This unique constraint IS the idempotency guarantee.
      await expect(db.xpEntry.create({ data: award })).rejects.toThrow();
    });
  });

  describe("prerequisite edges", () => {
    it("rejects an edge that names neither a quest nor a skill rank", async () => {
      const user = await createUser();
      const character = await createCharacter(user.id);
      const campaign = await createTinyCampaign(character.id);
      const group = await db.prereqGroup.create({
        data: { questId: campaign.questIds.gated, requireCount: 1 },
        select: { id: true },
      });
      await expect(
        db.questPrereqEdge.create({ data: { groupId: group.id } }),
      ).rejects.toThrow(/edge_quest_xor_skill/);
    });

    it("rejects an edge that names both", async () => {
      const user = await createUser();
      const character = await createCharacter(user.id);
      const campaign = await createTinyCampaign(character.id);
      const group = await db.prereqGroup.create({
        data: { questId: campaign.questIds.gated, requireCount: 1 },
        select: { id: true },
      });
      await expect(
        db.questPrereqEdge.create({
          data: {
            groupId: group.id,
            requiresQuestId: campaign.questIds.root,
            requiresSkillId: campaign.skillId,
            requiresRank: "ADEPT",
          },
        }),
      ).rejects.toThrow(/edge_quest_xor_skill/);
    });
  });

  describe("foreign keys and cascades", () => {
    it("rejects a character for a user that does not exist", async () => {
      await expect(
        db.character.create({ data: { userId: "no-such-user", name: "Ghost", spriteKey: "ninja-green" } }),
      ).rejects.toThrow();
    });

    it("rejects quest progress for a quest that does not exist", async () => {
      const user = await createUser();
      const character = await createCharacter(user.id);
      await expect(
        db.questProgress.create({
          data: { characterId: character.id, questId: "no-such-quest", status: "IN_PROGRESS" },
        }),
      ).rejects.toThrow();
    });

    it("cascades a deleted user through character and campaign", async () => {
      const user = await createUser();
      const character = await createCharacter(user.id);
      await createTinyCampaign(character.id);

      await db.user.delete({ where: { id: user.id } });

      expect(await db.character.count({ where: { id: character.id } })).toBe(0);
      expect(await db.campaign.count({ where: { characterId: character.id } })).toBe(0);
      expect(await db.quest.count()).toBe(0);
    });
  });

  describe("character sanity constraints", () => {
    it("rejects a negative XP total", async () => {
      const user = await createUser();
      await expect(createCharacter(user.id, { totalXp: -5 })).rejects.toThrow(
        /character_totals_non_negative/,
      );
    });

    it("rejects an absurd hub position", async () => {
      const user = await createUser();
      const character = await createCharacter(user.id);
      await expect(
        db.character.update({ where: { id: character.id }, data: { hubTileX: -1 } }),
      ).rejects.toThrow(/character_hub_position_sane/);
    });
  });
});
