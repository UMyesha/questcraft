import { afterAll, describe, expect, it } from "vitest";
import { db } from "./helpers";

/**
 * Proves the migration actually produced the invariants — including the
 * hand-written SQL Prisma cannot express. A constraint that exists only in a
 * migration file nobody applied is not a constraint.
 */
describe("applied migrations", () => {
  afterAll(async () => {
    await db.$disconnect();
  });

  it("has applied at least one migration, with no failures", async () => {
    const rows = await db.$queryRawUnsafe<Array<{ migration_name: string; finished_at: Date | null }>>(
      'SELECT migration_name, finished_at FROM "_prisma_migrations" ORDER BY started_at ASC',
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.finished_at !== null)).toBe(true);
  });

  it("created every expected table", async () => {
    const rows = await db.$queryRawUnsafe<Array<{ table_name: string }>>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
    );
    const tables = new Set(rows.map((row) => row.table_name));
    for (const expected of [
      "User",
      "Account",
      "Session",
      "VerificationToken",
      "Character",
      "CampaignGeneration",
      "Campaign",
      "Region",
      "QuestChain",
      "Quest",
      "PrereqGroup",
      "QuestPrereqEdge",
      "Skill",
      "SkillPrereqEdge",
      "QuestSkill",
      "QuestProgress",
      "XpEntry",
      "SkillMastery",
      "Trophy",
      "CharacterTrophy",
    ]) {
      expect(tables.has(expected), expected).toBe(true);
    }
  });

  it("created every hand-written CHECK constraint", async () => {
    const rows = await db.$queryRawUnsafe<Array<{ conname: string }>>(
      "SELECT conname FROM pg_constraint WHERE contype = 'c' AND connamespace = 'public'::regnamespace",
    );
    const names = new Set(rows.map((row) => row.conname));
    for (const expected of [
      "qp_completed_at_iff_completed",
      "qp_abandoned_at_iff_abandoned",
      "xp_skill_iff_skill_target",
      "xp_nonneg_unless_correction",
      "edge_quest_xor_skill",
      "prereq_group_require_count_non_negative",
      "character_hub_position_sane",
      "character_totals_non_negative",
      "mastery_xp_non_negative",
    ]) {
      expect(names.has(expected), expected).toBe(true);
    }
  });

  it("created the partial unique index for one ACTIVE campaign per character", async () => {
    const rows = await db.$queryRawUnsafe<Array<{ indexdef: string }>>(
      "SELECT indexdef FROM pg_indexes WHERE indexname = 'campaign_one_active_per_character'",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.indexdef).toMatch(/UNIQUE/i);
    // The WHERE clause is the point: only ACTIVE rows are constrained.
    expect(rows[0]?.indexdef).toMatch(/WHERE \(status = 'ACTIVE'/i);
  });

  it("keeps one-character-per-user as a database constraint", async () => {
    const rows = await db.$queryRawUnsafe<Array<{ indexdef: string }>>(
      `SELECT indexdef FROM pg_indexes WHERE tablename = 'Character' AND indexdef LIKE '%UNIQUE%userId%'`,
    );
    expect(rows.length).toBeGreaterThan(0);
  });
});
