/**
 * Turning quest facts into the shape the client draws.
 *
 * The client must not decide whether an Accept button may appear — that is a
 * state-machine question, and `toQuestView` already answers it by asking the
 * machine itself. So the affordances travel in the snapshot, derived here, and
 * both the server (building a snapshot from rows) and `applyWorldPatch`
 * (rebuilding one after a mutation) go through this single function.
 *
 * Rebuilding ALL quests after a patch rather than only the ones it names is
 * deliberate: changing the tracked quest alters `isTracked` on two of them, and
 * completing a campaign makes every quest unactionable. Recomputing the lot
 * from authoritative post-mutation values is O(n) over at most 120 quests and
 * leaves no way for the patch and the snapshot to disagree.
 */
import { toQuestView } from "../quests/view";
import type { Availability } from "../quests/availability";
import type { CampaignStatus, QuestKind, QuestProgressStatus } from "../types";
import type { QuestSnapshot } from "./snapshot.types";

/** The persisted and derived facts about one quest, before view derivation. */
export interface QuestFacts {
  readonly questId: string;
  readonly title: string;
  readonly kind: QuestKind;
  readonly regionId: string;
  readonly progress: QuestProgressStatus | null;
  readonly availability: Availability;
  readonly acceptanceCriteria: readonly string[];
}

export interface QuestDerivationContext {
  /** Nothing is actionable unless the campaign is ACTIVE. */
  readonly campaignStatus: CampaignStatus;
  readonly trackedQuestId: string | null;
}

export function toQuestSnapshot(
  facts: QuestFacts,
  context: QuestDerivationContext,
): QuestSnapshot {
  const view = toQuestView({
    questId: facts.questId,
    title: facts.title,
    progress: facts.progress,
    availability: facts.availability,
    campaignStatus: context.campaignStatus,
    requiredCriteria: facts.acceptanceCriteria,
    isTracked: context.trackedQuestId === facts.questId,
  });

  return {
    questId: facts.questId,
    title: facts.title,
    kind: facts.kind,
    regionId: facts.regionId,
    progress: facts.progress,
    availability: facts.availability,
    displayState: view.displayState,
    acceptanceCriteria: facts.acceptanceCriteria,
    canStart: view.canStart,
    canResume: view.canResume,
    canComplete: view.canComplete,
    canAbandon: view.canAbandon,
    isTracked: view.isTracked,
  };
}

/** Re-derives the view fields of every quest from its (possibly updated) facts. */
export function refreshQuestSnapshots(
  quests: readonly QuestSnapshot[],
  context: QuestDerivationContext,
): QuestSnapshot[] {
  return quests.map((quest) => toQuestSnapshot(quest, context));
}
