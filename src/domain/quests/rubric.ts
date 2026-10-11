/**
 * The XP rubric — the point where "AI proposes, the engine disposes" becomes
 * concrete.
 *
 * A generated campaign may say a quest is HARD; only this table decides that HARD
 * is worth 250 XP. The generation schema contains no field that can carry an XP
 * value, so it is type-impossible for generated content to influence progression.
 */
import type { QuestDifficulty } from "../types";

export const XP_BY_DIFFICULTY: Readonly<Record<QuestDifficulty, number>> = Object.freeze({
  TRIVIAL: 25,
  EASY: 60,
  STANDARD: 120,
  HARD: 250,
  BOSS: 600,
});

export const CHAIN_COMPLETION_BONUS = 150;
export const REGION_COMPLETION_BONUS = 500;
export const CAMPAIGN_COMPLETION_BONUS = 1000;

export function questXp(difficulty: QuestDifficulty): number {
  return XP_BY_DIFFICULTY[difficulty];
}

export interface MasteryAward {
  readonly skillId: string;
  readonly amount: number;
}

/**
 * Splits a quest's mastery pool across the skills it trains. Even split, with any
 * remainder going to the first skill so the awards always sum to the pool — the
 * ledger must reconcile exactly.
 */
export function splitMasteryXp(total: number, skillIds: readonly string[]): MasteryAward[] {
  if (skillIds.length === 0) return [];
  const pool = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : 0;
  const share = Math.floor(pool / skillIds.length);
  const remainder = pool - share * skillIds.length;
  return skillIds.map((skillId, index) => ({
    skillId,
    amount: index === 0 ? share + remainder : share,
  }));
}

/** Character XP and the matching mastery split for one completed quest. */
export function questAward(
  difficulty: QuestDifficulty,
  skillIds: readonly string[],
): { readonly characterXp: number; readonly mastery: MasteryAward[] } {
  const characterXp = questXp(difficulty);
  return { characterXp, mastery: splitMasteryXp(characterXp, skillIds) };
}
