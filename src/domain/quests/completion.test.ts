import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_COMPLETION_BONUS,
  CHAIN_COMPLETION_BONUS,
  REGION_COMPLETION_BONUS,
  XP_BY_DIFFICULTY,
} from "./rubric";
import { planKeys, planQuestCompletion, type CompletionPlanInput } from "./completion";

const base: CompletionPlanInput = {
  questProgressId: "qp-1",
  questId: "q-loops",
  difficulty: "STANDARD",
  kind: "STANDARD",
  skillIds: ["s-syntax", "s-flow"],
  // The chain still has `q-more` outstanding, so the base case earns no bonus.
  chain: { id: "ch-1", questIds: ["q-vars", "q-loops", "q-more"] },
  region: { id: "rg-1", questIds: ["q-vars", "q-loops", "q-more", "q-boss"] },
  campaign: { id: "cp-1", bossQuestIds: ["q-boss", "q-boss-2"] },
  completedQuestIds: new Set(["q-vars", "q-loops"]),
};

const plan = (overrides: Partial<CompletionPlanInput> = {}) =>
  planQuestCompletion({ ...base, ...overrides });

/** The completed set in which this quest finishes its chain, but no more. */
const CHAIN_FINISHED = new Set(["q-vars", "q-loops", "q-more"]);

describe("planQuestCompletion", () => {
  it("awards the rubric's value for the difficulty, never a client's number", () => {
    const result = plan();
    const characterEntry = result.entries.find((entry) => entry.target === "CHARACTER");
    expect(characterEntry?.amount).toBe(XP_BY_DIFFICULTY.STANDARD);
  });

  it("writes one character row and one row per trained skill", () => {
    const result = plan();
    expect(result.entries.filter((entry) => entry.target === "CHARACTER")).toHaveLength(1);
    expect(result.entries.filter((entry) => entry.target === "SKILL")).toHaveLength(2);
  });

  it("keeps character XP and skill XP independently auditable", () => {
    const result = plan();
    const skillTotal = result.entries
      .filter((entry) => entry.target === "SKILL")
      .reduce((sum, entry) => sum + entry.amount, 0);
    // The split sums to the character award but is carried by its own rows, so
    // SUM(CHARACTER) and SUM(skillId = s) are each checkable on their own.
    expect(skillTotal).toBe(XP_BY_DIFFICULTY.STANDARD);
    expect(result.characterXp).toBe(XP_BY_DIFFICULTY.STANDARD);
    expect(result.masteryAwards).toEqual([
      { skillId: "s-syntax", amount: 60 },
      { skillId: "s-flow", amount: 60 },
    ]);
  });

  it("gives an odd remainder to the first skill so the ledger reconciles exactly", () => {
    const result = plan({ difficulty: "TRIVIAL", skillIds: ["a", "b"] });
    expect(result.masteryAwards).toEqual([
      { skillId: "a", amount: 13 },
      { skillId: "b", amount: 12 },
    ]);
    expect(result.masteryAwards.reduce((sum, award) => sum + award.amount, 0)).toBe(
      XP_BY_DIFFICULTY.TRIVIAL,
    );
  });

  it("handles a quest that trains no skill", () => {
    const result = plan({ skillIds: [] });
    expect(result.entries.filter((entry) => entry.target === "SKILL")).toHaveLength(0);
    expect(result.masteryAwards).toEqual([]);
    expect(result.characterXp).toBe(XP_BY_DIFFICULTY.STANDARD);
  });

  it("records a boss turn-in as BOSS_DEFEATED, not a larger QUEST_COMPLETED", () => {
    const result = plan({ kind: "BOSS", difficulty: "BOSS" });
    expect(result.entries[0]?.reason).toBe("BOSS_DEFEATED");
    expect(result.entries[0]?.amount).toBe(XP_BY_DIFFICULTY.BOSS);
    for (const entry of result.entries.filter((e) => e.target === "SKILL")) {
      expect(entry.reason).toBe("BOSS_DEFEATED");
    }
  });

  it("derives every key from the PROGRESS row, so a future re-completion may re-award", () => {
    expect(planKeys(plan())).toEqual([
      "qc:qp-1:char",
      "qc:qp-1:skill:s-syntax",
      "qc:qp-1:skill:s-flow",
    ]);
    // A different progress row for the same quest produces different keys.
    expect(planKeys(plan({ questProgressId: "qp-2" }))[0]).toBe("qc:qp-2:char");
  });

  it("never emits a duplicate key within one plan", () => {
    const keys = planKeys(
      plan({
        completedQuestIds: new Set(["q-vars", "q-loops", "q-more", "q-boss", "q-boss-2"]),
      }),
    );
    expect(keys).toHaveLength(6);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("marks SKILL rows with their skill and CHARACTER rows without one", () => {
    for (const entry of plan().entries) {
      expect(entry.skillId === null, entry.idempotencyKey).toBe(entry.target === "CHARACTER");
    }
  });

  describe("bonuses", () => {
    it("adds no bonus while the chain is unfinished", () => {
      const result = plan({ completedQuestIds: new Set(["q-loops"]) });
      expect(result.chainCompleted).toBe(false);
      expect(result.regionCompleted).toBe(false);
      expect(result.campaignCompleted).toBe(false);
      expect(result.characterXp).toBe(XP_BY_DIFFICULTY.STANDARD);
    });

    it("adds the chain bonus on the quest that finishes the chain", () => {
      const result = plan({ completedQuestIds: CHAIN_FINISHED });
      expect(result.chainCompleted).toBe(true);
      const bonus = result.entries.find((entry) => entry.reason === "CHAIN_COMPLETED");
      expect(bonus).toMatchObject({
        amount: CHAIN_COMPLETION_BONUS,
        target: "CHARACTER",
        sourceType: "CHAIN",
        sourceId: "ch-1",
        idempotencyKey: "chain:ch-1",
      });
      expect(result.characterXp).toBe(XP_BY_DIFFICULTY.STANDARD + CHAIN_COMPLETION_BONUS);
    });

    it("keys the chain bonus on the chain, so only one quest can ever award it", () => {
      // Completing a DIFFERENT quest that also finishes the chain derives the
      // same key, which the unique constraint then rejects.
      const first = plan({ questId: "q-loops", completedQuestIds: CHAIN_FINISHED });
      const second = plan({
        questProgressId: "qp-9",
        questId: "q-vars",
        completedQuestIds: CHAIN_FINISHED,
      });
      const keyOf = (p: typeof first) =>
        p.entries.find((entry) => entry.reason === "CHAIN_COMPLETED")?.idempotencyKey;
      expect(keyOf(first)).toBe(keyOf(second));
    });

    it("stacks chain, region and campaign bonuses on the final boss", () => {
      const result = plan({
        questId: "q-boss-2",
        kind: "BOSS",
        difficulty: "BOSS",
        skillIds: [],
        chain: { id: "ch-2", questIds: ["q-boss-2"] },
        region: { id: "rg-2", questIds: ["q-boss-2"] },
        completedQuestIds: new Set(["q-vars", "q-loops", "q-more", "q-boss", "q-boss-2"]),
      });

      expect(result.chainCompleted).toBe(true);
      expect(result.regionCompleted).toBe(true);
      expect(result.campaignCompleted).toBe(true);
      expect(result.characterXp).toBe(
        XP_BY_DIFFICULTY.BOSS +
          CHAIN_COMPLETION_BONUS +
          REGION_COMPLETION_BONUS +
          CAMPAIGN_COMPLETION_BONUS,
      );
      expect(result.entries.map((entry) => entry.reason)).toEqual([
        "BOSS_DEFEATED",
        "CHAIN_COMPLETED",
        "REGION_CLEARED",
        "CAMPAIGN_CLEARED",
      ]);
    });

    it("does not complete the campaign until every region's boss is cleared", () => {
      const result = plan({
        questId: "q-boss",
        kind: "BOSS",
        completedQuestIds: new Set(["q-vars", "q-loops", "q-more", "q-boss"]),
      });
      expect(result.campaignCompleted).toBe(false);
      expect(result.entries.some((entry) => entry.reason === "CAMPAIGN_CLEARED")).toBe(false);
    });

    it("is a pure function of its input — same input, identical plan", () => {
      expect(plan()).toEqual(plan());
    });
  });
});
