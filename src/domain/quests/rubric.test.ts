import { describe, expect, it } from "vitest";
import { QUEST_DIFFICULTIES } from "../types";
import {
  CAMPAIGN_COMPLETION_BONUS,
  CHAIN_COMPLETION_BONUS,
  REGION_COMPLETION_BONUS,
  XP_BY_DIFFICULTY,
  questAward,
  questXp,
  splitMasteryXp,
} from "./rubric";

describe("XP rubric", () => {
  it("prices every difficulty", () => {
    for (const difficulty of QUEST_DIFFICULTIES) {
      expect(questXp(difficulty), difficulty).toBeGreaterThan(0);
    }
    expect(Object.keys(XP_BY_DIFFICULTY).sort()).toEqual([...QUEST_DIFFICULTIES].sort());
  });

  it("increases with difficulty, with boss quests worth the most", () => {
    const values = QUEST_DIFFICULTIES.map(questXp);
    for (let index = 1; index < values.length; index++) {
      expect(values[index], QUEST_DIFFICULTIES[index]).toBeGreaterThan(values[index - 1] as number);
    }
    expect(questXp("BOSS")).toBe(600);
  });

  it("awards a first level-up inside one or two quests", () => {
    expect(questXp("STANDARD")).toBe(120);
  });

  it("orders the milestone bonuses by scope", () => {
    expect(CHAIN_COMPLETION_BONUS).toBeLessThan(REGION_COMPLETION_BONUS);
    expect(REGION_COMPLETION_BONUS).toBeLessThan(CAMPAIGN_COMPLETION_BONUS);
  });
});

describe("splitMasteryXp", () => {
  it("splits evenly across skills", () => {
    expect(splitMasteryXp(120, ["a", "b"])).toEqual([
      { skillId: "a", amount: 60 },
      { skillId: "b", amount: 60 },
    ]);
  });

  it("gives the remainder to the first skill so the sum is exact", () => {
    const awards = splitMasteryXp(100, ["a", "b", "c"]);
    expect(awards.map((award) => award.amount)).toEqual([34, 33, 33]);
    expect(awards.reduce((sum, award) => sum + award.amount, 0)).toBe(100);
  });

  it("always sums to the pool", () => {
    for (const total of [0, 1, 25, 60, 120, 250, 600, 997]) {
      for (const count of [1, 2, 3]) {
        const skills = Array.from({ length: count }, (_, index) => `s${index}`);
        const sum = splitMasteryXp(total, skills).reduce((acc, award) => acc + award.amount, 0);
        expect(sum, `${total} over ${count}`).toBe(total);
      }
    }
  });

  it("awards nothing when a quest trains no skills", () => {
    expect(splitMasteryXp(120, [])).toEqual([]);
  });

  it("clamps nonsense input instead of emitting negative XP", () => {
    expect(splitMasteryXp(-50, ["a"])).toEqual([{ skillId: "a", amount: 0 }]);
    expect(splitMasteryXp(Number.NaN, ["a"])).toEqual([{ skillId: "a", amount: 0 }]);
  });
});

describe("questAward", () => {
  it("pairs character XP with the mastery split", () => {
    expect(questAward("STANDARD", ["python", "testing"])).toEqual({
      characterXp: 120,
      mastery: [
        { skillId: "python", amount: 60 },
        { skillId: "testing", amount: 60 },
      ],
    });
  });

  it("keeps the character award even with no skills", () => {
    expect(questAward("BOSS", [])).toEqual({ characterXp: 600, mastery: [] });
  });
});
