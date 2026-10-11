import { describe, expect, it } from "vitest";
import { CUMULATIVE_XP, MAX_LEVEL, MIN_LEVEL, levelFromXp, levelUpOccurred, xpToNextLevel } from "./curve";

describe("xpToNextLevel", () => {
  it("starts small enough that the first level-up lands in the first session", () => {
    expect(xpToNextLevel(1)).toBe(100);
  });

  it("increases monotonically across every level", () => {
    for (let level = MIN_LEVEL; level < MAX_LEVEL - 1; level++) {
      expect(xpToNextLevel(level + 1), `level ${level}`).toBeGreaterThan(xpToNextLevel(level));
    }
  });

  it("rounds every requirement to a readable multiple of 10", () => {
    for (let level = MIN_LEVEL; level < MAX_LEVEL; level++) {
      expect(xpToNextLevel(level) % 10, `level ${level}`).toBe(0);
    }
  });

  it("returns 0 outside the playable range", () => {
    expect(xpToNextLevel(MAX_LEVEL)).toBe(0);
    expect(xpToNextLevel(0)).toBe(0);
    expect(xpToNextLevel(-5)).toBe(0);
  });
});

describe("CUMULATIVE_XP", () => {
  it("starts level 1 at zero XP and grows strictly", () => {
    expect(CUMULATIVE_XP[MIN_LEVEL]).toBe(0);
    for (let level = MIN_LEVEL; level < MAX_LEVEL; level++) {
      expect(CUMULATIVE_XP[level + 1] as number).toBeGreaterThan(CUMULATIVE_XP[level] as number);
    }
  });

  it("has an entry for every level", () => {
    expect(CUMULATIVE_XP).toHaveLength(MAX_LEVEL + 1);
  });
});

describe("levelFromXp", () => {
  // Exhaustive rather than sampled: the domain is only 50 levels wide.
  it("returns exactly level n at that level's cumulative requirement", () => {
    for (let level = MIN_LEVEL; level <= MAX_LEVEL; level++) {
      expect(levelFromXp(CUMULATIVE_XP[level] as number).level, `level ${level}`).toBe(level);
    }
  });

  it("returns level n-1 one XP below the boundary", () => {
    // The off-by-one that always bites.
    for (let level = MIN_LEVEL + 1; level <= MAX_LEVEL; level++) {
      expect(levelFromXp((CUMULATIVE_XP[level] as number) - 1).level, `level ${level}`).toBe(level - 1);
    }
  });

  it("keeps progress inside [0,1) below max level and exactly 1 at max", () => {
    for (let level = MIN_LEVEL; level < MAX_LEVEL; level++) {
      const info = levelFromXp(CUMULATIVE_XP[level] as number);
      expect(info.progress, `level ${level}`).toBeGreaterThanOrEqual(0);
      expect(info.progress, `level ${level}`).toBeLessThan(1);
    }
    expect(levelFromXp(CUMULATIVE_XP[MAX_LEVEL] as number).progress).toBe(1);
  });

  it("accounts for every XP point: floor + xpIntoLevel === totalXp", () => {
    for (const totalXp of [0, 1, 99, 100, 101, 5_000, 123_456]) {
      const info = levelFromXp(totalXp);
      expect((CUMULATIVE_XP[info.level] as number) + info.xpIntoLevel, `xp ${totalXp}`).toBe(totalXp);
    }
  });

  it("reports the XP still owed for the next level", () => {
    const info = levelFromXp(40);
    expect(info.level).toBe(1);
    expect(info.xpForNextLevel).toBe(60);
    expect(levelFromXp(CUMULATIVE_XP[MAX_LEVEL] as number).xpForNextLevel).toBeNull();
  });

  it("clamps at both ends instead of looping or going negative", () => {
    expect(levelFromXp(-1).level).toBe(MIN_LEVEL);
    expect(levelFromXp(0).level).toBe(MIN_LEVEL);
    expect(levelFromXp(Number.MAX_SAFE_INTEGER).level).toBe(MAX_LEVEL);
    expect(levelFromXp(Number.NaN).level).toBe(MIN_LEVEL);
    expect(levelFromXp(Number.POSITIVE_INFINITY).level).toBe(MIN_LEVEL);
  });

  it("never decreases as XP increases", () => {
    let previous = 0;
    for (let xp = 0; xp < 20_000; xp += 137) {
      const level = levelFromXp(xp).level;
      expect(level).toBeGreaterThanOrEqual(previous);
      previous = level;
    }
  });

  it("floors fractional XP", () => {
    expect(levelFromXp(99.9).level).toBe(1);
    expect(levelFromXp(100.9)).toMatchObject({ level: 2, xpIntoLevel: 0 });
  });
});

describe("levelUpOccurred", () => {
  it("detects crossing a boundary, and only crossing", () => {
    expect(levelUpOccurred(99, 100)).toBe(true);
    expect(levelUpOccurred(100, 101)).toBe(false);
    expect(levelUpOccurred(0, 99)).toBe(false);
    expect(levelUpOccurred(0, 10_000)).toBe(true);
  });
});
