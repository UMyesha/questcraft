/**
 * When is a chain, a region, or a whole campaign finished?
 *
 * All three are the same question asked of a different set of quests, and all
 * three are DERIVED — there is no `RegionUnlock` table and no `completedAt`
 * bookkeeping to keep in step. The completion service asks these predicates
 * inside its transaction, with the completed set as it will be once the current
 * write lands.
 *
 * A campaign is complete when every region's BOSS quest is completed. Because
 * region n+1 is gated on region n's boss, and each boss requires its chains'
 * terminal quests, the final region's boss is always the last satisfiable
 * condition — so this predicate flips exactly once, on the last boss.
 */

/**
 * True only when the set is non-empty and fully completed. The emptiness guard
 * matters: a chain with no quests, or a campaign whose bosses failed to
 * generate, must not read as "finished".
 */
export function allCompleted(
  questIds: readonly string[],
  completedQuestIds: ReadonlySet<string>,
): boolean {
  if (questIds.length === 0) return false;
  return questIds.every((questId) => completedQuestIds.has(questId));
}

export function isChainComplete(
  chainQuestIds: readonly string[],
  completedQuestIds: ReadonlySet<string>,
): boolean {
  return allCompleted(chainQuestIds, completedQuestIds);
}

export function isRegionComplete(
  regionQuestIds: readonly string[],
  completedQuestIds: ReadonlySet<string>,
): boolean {
  return allCompleted(regionQuestIds, completedQuestIds);
}

export function isCampaignComplete(
  bossQuestIds: readonly string[],
  completedQuestIds: ReadonlySet<string>,
): boolean {
  return allCompleted(bossQuestIds, completedQuestIds);
}
