/**
 * Skill mastery ranks.
 *
 * Deliberately coarser than the character level curve: mastery is a statement
 * about the player ("Adept of Async Python"), not a meter. Five ranks means each
 * rank-up is worth a screen shake; fifty would be noise.
 */

export const SKILL_RANKS = ["NOVICE", "APPRENTICE", "ADEPT", "EXPERT", "MASTER"] as const;
export type SkillRank = (typeof SKILL_RANKS)[number];

/** Mastery XP required to hold each rank, by rank index. */
export const MASTERY_THRESHOLDS: readonly number[] = Object.freeze([0, 300, 900, 2000, 4500]);

export const LOWEST_RANK: SkillRank = "NOVICE";
export const HIGHEST_RANK: SkillRank = "MASTER";

export function rankIndex(rank: SkillRank): number {
  return SKILL_RANKS.indexOf(rank);
}

/** Negative when `a` is lower, positive when higher, 0 when equal. */
export function compareRanks(a: SkillRank, b: SkillRank): number {
  return rankIndex(a) - rankIndex(b);
}

export function meetsRank(have: SkillRank, needed: SkillRank): boolean {
  return compareRanks(have, needed) >= 0;
}

export function rankFromXp(xp: number): SkillRank {
  const clamped = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
  let rank: SkillRank = LOWEST_RANK;
  for (let index = 0; index < SKILL_RANKS.length; index++) {
    if (clamped >= (MASTERY_THRESHOLDS[index] as number)) rank = SKILL_RANKS[index] as SkillRank;
  }
  return rank;
}

export interface MasteryInfo {
  readonly rank: SkillRank;
  readonly xp: number;
  readonly xpIntoRank: number;
  /** XP still required for the next rank, or null at MASTER. */
  readonly xpForNextRank: number | null;
  readonly progress: number;
}

export function masteryFromXp(xp: number): MasteryInfo {
  const clamped = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
  const rank = rankFromXp(clamped);
  const index = rankIndex(rank);
  const floorXp = MASTERY_THRESHOLDS[index] as number;
  const xpIntoRank = clamped - floorXp;

  if (index >= SKILL_RANKS.length - 1) {
    return { rank, xp: clamped, xpIntoRank, xpForNextRank: null, progress: 1 };
  }
  // Thresholds increase strictly, so the span is always positive here.
  const span = (MASTERY_THRESHOLDS[index + 1] as number) - floorXp;
  return {
    rank,
    xp: clamped,
    xpIntoRank,
    xpForNextRank: span - xpIntoRank,
    progress: xpIntoRank / span,
  };
}

export function rankUpOccurred(beforeXp: number, afterXp: number): boolean {
  return compareRanks(rankFromXp(afterXp), rankFromXp(beforeXp)) > 0;
}
