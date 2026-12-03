/**
 * What one quest completion is worth — decided entirely before any I/O.
 *
 * The service's job is to write exactly what this returns, in one transaction.
 * Keeping the arithmetic, the reasons, the idempotency keys and the bonus
 * conditions here means every one of them is testable without a database, and
 * that there is no second place where "how much XP is this?" gets answered.
 *
 * Nothing here reads a clock, a random source, or a client value. The only
 * numbers that exist come from the Phase 2 rubric.
 */
import { isCampaignComplete, isChainComplete, isRegionComplete } from "../campaign/completion";
import type { QuestDifficulty, QuestKind, XpReason, XpTarget } from "../types";
import {
  campaignCompletionKey,
  chainCompletionKey,
  questCompletionKeys,
  regionCompletionKey,
} from "../xp/keys";
import {
  CAMPAIGN_COMPLETION_BONUS,
  CHAIN_COMPLETION_BONUS,
  REGION_COMPLETION_BONUS,
  questAward,
} from "./rubric";

/** One row destined for the append-only ledger. */
export interface LedgerEntryPlan {
  readonly target: XpTarget;
  /** Required iff target is SKILL — a database CHECK enforces the same rule. */
  readonly skillId: string | null;
  readonly amount: number;
  readonly reason: XpReason;
  readonly sourceType: string;
  readonly sourceId: string;
  /** Server-derived; the unique constraint on it IS the idempotency guarantee. */
  readonly idempotencyKey: string;
}

export interface CompletionPlanInput {
  /** The progress row's id — keys derive from this, not from the quest id. */
  readonly questProgressId: string;
  readonly questId: string;
  readonly difficulty: QuestDifficulty;
  readonly kind: QuestKind;
  /** The skills this quest trains; the mastery pool is split across them. */
  readonly skillIds: readonly string[];
  readonly chain: { readonly id: string; readonly questIds: readonly string[] };
  readonly region: { readonly id: string; readonly questIds: readonly string[] };
  readonly campaign: { readonly id: string; readonly bossQuestIds: readonly string[] };
  /** The completed set AS IT WILL BE once this completion is written. */
  readonly completedQuestIds: ReadonlySet<string>;
}

export interface CompletionPlan {
  readonly entries: readonly LedgerEntryPlan[];
  /** Sum of the CHARACTER rows — quest award plus any bonuses. */
  readonly characterXp: number;
  /** Per-skill XP delta, in the order the skills were given. */
  readonly masteryAwards: ReadonlyArray<{ readonly skillId: string; readonly amount: number }>;
  readonly chainCompleted: boolean;
  readonly regionCompleted: boolean;
  readonly campaignCompleted: boolean;
}

/** A boss turn-in is a different kind of event in the ledger, not a bigger one. */
function questReason(kind: QuestKind): XpReason {
  return kind === "BOSS" ? "BOSS_DEFEATED" : "QUEST_COMPLETED";
}

export function planQuestCompletion(input: CompletionPlanInput): CompletionPlan {
  const award = questAward(input.difficulty, input.skillIds);
  const keys = questCompletionKeys(input.questProgressId, input.skillIds);
  const reason = questReason(input.kind);
  const entries: LedgerEntryPlan[] = [
    {
      target: "CHARACTER",
      skillId: null,
      amount: award.characterXp,
      reason,
      sourceType: "QUEST",
      sourceId: input.questId,
      idempotencyKey: keys.character,
    },
  ];

  // One row per trained skill, keyed per skill, so a partial write is impossible
  // to mistake for a complete one.
  for (const [index, skill] of keys.skills.entries()) {
    entries.push({
      target: "SKILL",
      skillId: skill.skillId,
      amount: award.mastery[index]?.amount ?? 0,
      reason,
      sourceType: "QUEST",
      sourceId: input.questId,
      idempotencyKey: skill.key,
    });
  }

  // Bonuses are character-only and keyed on the chain/region/campaign rather
  // than on this completion, so whichever quest happens to finish the group
  // awards it exactly once and a replay cannot award it again.
  const chainCompleted = isChainComplete(input.chain.questIds, input.completedQuestIds);
  if (chainCompleted) {
    entries.push({
      target: "CHARACTER",
      skillId: null,
      amount: CHAIN_COMPLETION_BONUS,
      reason: "CHAIN_COMPLETED",
      sourceType: "CHAIN",
      sourceId: input.chain.id,
      idempotencyKey: chainCompletionKey(input.chain.id),
    });
  }

  const regionCompleted = isRegionComplete(input.region.questIds, input.completedQuestIds);
  if (regionCompleted) {
    entries.push({
      target: "CHARACTER",
      skillId: null,
      amount: REGION_COMPLETION_BONUS,
      reason: "REGION_CLEARED",
      sourceType: "REGION",
      sourceId: input.region.id,
      idempotencyKey: regionCompletionKey(input.region.id),
    });
  }

  const campaignCompleted = isCampaignComplete(
    input.campaign.bossQuestIds,
    input.completedQuestIds,
  );
  if (campaignCompleted) {
    entries.push({
      target: "CHARACTER",
      skillId: null,
      amount: CAMPAIGN_COMPLETION_BONUS,
      reason: "CAMPAIGN_CLEARED",
      sourceType: "CAMPAIGN",
      sourceId: input.campaign.id,
      idempotencyKey: campaignCompletionKey(input.campaign.id),
    });
  }

  const characterXp = entries
    .filter((entry) => entry.target === "CHARACTER")
    .reduce((total, entry) => total + entry.amount, 0);

  return {
    entries,
    characterXp,
    masteryAwards: award.mastery,
    chainCompleted,
    regionCompleted,
    campaignCompleted,
  };
}

/** Every key the plan uses — handy for asserting idempotency boundaries. */
export function planKeys(plan: CompletionPlan): string[] {
  return plan.entries.map((entry) => entry.idempotencyKey);
}
