import { describe, expect, it } from "vitest";
import {
  HIGHEST_RANK,
  LOWEST_RANK,
  MASTERY_THRESHOLDS,
  SKILL_RANKS,
  compareRanks,
  masteryFromXp,
  meetsRank,
  rankFromXp,
  rankIndex,
  rankUpOccurred,
} from "./mastery";

describe("rank ordering", () => {
  it("orders the five ranks", () => {
    expect(SKILL_RANKS).toEqual(["NOVICE", "APPRENTICE", "ADEPT", "EXPERT", "MASTER"]);
    expect(LOWEST_RANK).toBe("NOVICE");
    expect(HIGHEST_RANK).toBe("MASTER");
    expect(MASTERY_THRESHOLDS).toHaveLength(SKILL_RANKS.length);
  });

  it("compares ranks by position", () => {
    expect(compareRanks("NOVICE", "MASTER")).toBeLessThan(0);
    expect(compareRanks("MASTER", "NOVICE")).toBeGreaterThan(0);
    expect(compareRanks("ADEPT", "ADEPT")).toBe(0);
    expect(rankIndex("EXPERT")).toBe(3);
  });

  it("treats a higher rank as meeting a lower requirement", () => {
    expect(meetsRank("MASTER", "ADEPT")).toBe(true);
    expect(meetsRank("ADEPT", "ADEPT")).toBe(true);
    expect(meetsRank("APPRENTICE", "ADEPT")).toBe(false);
  });
});

describe("rankFromXp boundaries", () => {
  it("promotes exactly at each threshold", () => {
    for (let index = 0; index < SKILL_RANKS.length; index++) {
      const threshold = MASTERY_THRESHOLDS[index] as number;
      expect(rankFromXp(threshold), `threshold ${threshold}`).toBe(SKILL_RANKS[index]);
    }
  });

  it("stays at the lower rank one XP below each threshold", () => {
    for (let index = 1; index < SKILL_RANKS.length; index++) {
      const threshold = MASTERY_THRESHOLDS[index] as number;
      expect(rankFromXp(threshold - 1), `threshold ${threshold}`).toBe(SKILL_RANKS[index - 1]);
    }
  });

  it("clamps below zero and above the top threshold", () => {
    expect(rankFromXp(-100)).toBe("NOVICE");
    expect(rankFromXp(Number.NaN)).toBe("NOVICE");
    expect(rankFromXp(1_000_000)).toBe("MASTER");
  });

  it("never decreases as XP grows", () => {
    let previous = -1;
    for (let xp = 0; xp <= 5000; xp += 50) {
      const index = rankIndex(rankFromXp(xp));
      expect(index).toBeGreaterThanOrEqual(previous);
      previous = index;
    }
  });
});

describe("masteryFromXp", () => {
  it("reports progress within a rank", () => {
    expect(masteryFromXp(300)).toEqual({
      rank: "APPRENTICE",
      xp: 300,
      xpIntoRank: 0,
      xpForNextRank: 600,
      progress: 0,
    });
    expect(masteryFromXp(600).progress).toBeCloseTo(0.5, 6);
  });

  it("tops out at MASTER with no next rank", () => {
    const info = masteryFromXp(9999);
    expect(info.rank).toBe("MASTER");
    expect(info.xpForNextRank).toBeNull();
    expect(info.progress).toBe(1);
  });

  it("keeps progress inside [0,1) below MASTER", () => {
    for (let xp = 0; xp < 4500; xp += 97) {
      const info = masteryFromXp(xp);
      expect(info.progress, `xp ${xp}`).toBeGreaterThanOrEqual(0);
      expect(info.progress, `xp ${xp}`).toBeLessThan(1);
    }
  });

  it("accounts for every XP point", () => {
    for (const xp of [0, 1, 299, 300, 2500, 4499, 4500]) {
      const info = masteryFromXp(xp);
      expect((MASTERY_THRESHOLDS[rankIndex(info.rank)] as number) + info.xpIntoRank, `xp ${xp}`).toBe(xp);
    }
  });

  it("clamps nonsense input instead of propagating NaN", () => {
    expect(masteryFromXp(Number.NaN)).toMatchObject({ rank: "NOVICE", xp: 0, xpIntoRank: 0 });
    expect(masteryFromXp(-10)).toMatchObject({ rank: "NOVICE", xp: 0 });
    expect(masteryFromXp(350.9).xp).toBe(350);
  });
});

describe("rankUpOccurred", () => {
  it("detects crossing a threshold, and only crossing", () => {
    expect(rankUpOccurred(299, 300)).toBe(true);
    expect(rankUpOccurred(300, 400)).toBe(false);
    expect(rankUpOccurred(0, 4500)).toBe(true);
    expect(rankUpOccurred(4500, 9000)).toBe(false);
  });
});
