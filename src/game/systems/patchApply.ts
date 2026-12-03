/**
 * Turning a WorldPatch into a sequence of celebrations.
 *
 * This is the whole decision — pure, ordered, and testable without Phaser.
 * `UIScene` only executes what it returns, which is why "does a replay
 * celebrate?" is answered by a unit test rather than by watching the screen.
 *
 * Two rules the rest of the game depends on:
 *   - An idempotent patch plans NOTHING. A replayed completion must apply its
 *     state silently; a second fanfare for the same quest is a bug the player
 *     can see.
 *   - The order is the game-feel order from the frozen plan: the turn-in lands,
 *     XP floats and the bar fills, a rank-up shakes the screen, newly-opened
 *     quests ping, and only then does a level-up take over the screen.
 *
 * Region unlocking is deliberately absent. The patch carries `regionsUnlocked`
 * because that is progression state, but the portal-shattering camera beat is
 * Phase 7 and nothing here plays it.
 */
import { levelUpIn, type WorldPatch } from "@/domain/world/snapshot.types";
import type { SkillRank } from "@/domain/xp/mastery";
import type { FxKind } from "../bridge/types";

export type FxStep =
  | { readonly kind: "QUEST_COMPLETE"; readonly questIds: readonly string[] }
  | { readonly kind: "XP_GAIN"; readonly amount: number; readonly total: number }
  | { readonly kind: "SKILL_RANK_UP"; readonly skillId: string; readonly rank: SkillRank }
  | { readonly kind: "QUEST_READY"; readonly questIds: readonly string[] }
  | { readonly kind: "LEVEL_UP"; readonly level: number }
  | { readonly kind: "CAMPAIGN_CLEARED" };

export function planFx(patch: WorldPatch): FxStep[] {
  // Replays are normal, not celebratory.
  if (patch.idempotent) return [];

  const steps: FxStep[] = [];

  const completed = patch.quests
    .filter((quest) => quest.progress === "COMPLETED")
    .map((quest) => quest.questId);
  if (completed.length > 0) steps.push({ kind: "QUEST_COMPLETE", questIds: completed });

  if (patch.xp.gained > 0) {
    steps.push({ kind: "XP_GAIN", amount: patch.xp.gained, total: patch.xp.total });
  }

  for (const entry of patch.mastery) {
    if (!entry.rankChanged) continue;
    steps.push({ kind: "SKILL_RANK_UP", skillId: entry.skillId, rank: entry.rank });
  }

  // Newly opened doors: in the patch, available and not yet begun.
  const ready = patch.quests
    .filter((quest) => quest.progress === null && quest.availability.kind === "AVAILABLE")
    .map((quest) => quest.questId);
  if (ready.length > 0) steps.push({ kind: "QUEST_READY", questIds: ready });

  if (levelUpIn(patch)) steps.push({ kind: "LEVEL_UP", level: patch.level.after });
  if (patch.campaignCompleted) steps.push({ kind: "CAMPAIGN_CLEARED" });

  return steps;
}

/**
 * The effect React should wait for before closing the overlay — so the payoff
 * happens while the overlay is still up, as the frozen plan requires. Null when
 * there is nothing to celebrate.
 */
export function lastFxKind(patch: WorldPatch): FxKind | null {
  const steps = planFx(patch);
  return steps.length === 0 ? null : (steps[steps.length - 1] as FxStep).kind;
}
