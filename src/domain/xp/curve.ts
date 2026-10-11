/**
 * Character level curve.
 *
 * `xpToNextLevel(n) = round(100 * n^1.5 / 10) * 10`
 *
 * Polynomial growth, not linear and not exponential: a constant XP-per-level
 * curve IS a progress bar, which is the most "productivity app" thing the game
 * could ship, while an exponential curve makes level 20+ unreachable and the
 * number meaningless. Level 2 arrives after roughly one quest so the first
 * level-up lands in the first session.
 *
 * Levels are read from a precomputed cumulative table by binary search, so the
 * lookup is O(log MAX_LEVEL) no matter how much XP a character has.
 */

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 50;

const BASE = 100;
const EXPONENT = 1.5;
const ROUND_TO = 10;

/** XP required to advance FROM `level` TO `level + 1`. */
export function xpToNextLevel(level: number): number {
  if (level < MIN_LEVEL || level >= MAX_LEVEL) return 0;
  return Math.round((BASE * Math.pow(level, EXPONENT)) / ROUND_TO) * ROUND_TO;
}

/** CUMULATIVE_XP[n] = total XP needed to BE level n. Index 0 is unused. */
export const CUMULATIVE_XP: readonly number[] = (() => {
  const table = [0, 0];
  for (let level = MIN_LEVEL; level < MAX_LEVEL; level++) {
    table.push((table[level] as number) + xpToNextLevel(level));
  }
  return Object.freeze(table);
})();

export interface LevelInfo {
  readonly level: number;
  readonly totalXp: number;
  readonly xpIntoLevel: number;
  /** XP still required for the next level, or null at MAX_LEVEL. */
  readonly xpForNextLevel: number | null;
  /** 0..1 for the HUD bar; exactly 1 at MAX_LEVEL. */
  readonly progress: number;
}

export function levelFromXp(totalXp: number): LevelInfo {
  const clamped = Number.isFinite(totalXp) ? Math.max(0, Math.floor(totalXp)) : 0;

  // Binary search for the highest level whose cumulative requirement is met.
  let low = MIN_LEVEL;
  let high = MAX_LEVEL;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if ((CUMULATIVE_XP[mid] as number) <= clamped) low = mid;
    else high = mid - 1;
  }

  const level = low;
  const floorXp = CUMULATIVE_XP[level] as number;
  const xpIntoLevel = clamped - floorXp;
  if (level >= MAX_LEVEL) {
    return { level, totalXp: clamped, xpIntoLevel, xpForNextLevel: null, progress: 1 };
  }
  // Below MAX_LEVEL the requirement is always positive, so no divide-by-zero guard.
  const needed = xpToNextLevel(level);
  return {
    level,
    totalXp: clamped,
    xpIntoLevel,
    xpForNextLevel: needed - xpIntoLevel,
    progress: xpIntoLevel / needed,
  };
}

/** Convenience for the common "did this award cross a level boundary?" question. */
export function levelUpOccurred(beforeXp: number, afterXp: number): boolean {
  return levelFromXp(afterXp).level > levelFromXp(beforeXp).level;
}
