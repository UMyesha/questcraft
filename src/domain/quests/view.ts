/**
 * The quest view model: the only quest shape the UI ever sees.
 *
 * Affordances (`canStart`, `canComplete`…) are computed by asking the state
 * machine itself, so a button can never appear for a transition the engine would
 * reject. `displayState` uses the game's vocabulary — the word "task" does not
 * exist in this codebase.
 */
import type { CampaignStatus, QuestProgressStatus } from "../types";
import { describeAvailability, isAvailable, type Availability } from "./availability";
import { stateOf, transition, type QuestState } from "./stateMachine";

export const QUEST_DISPLAY_STATES = ["SEALED", "READY", "ACCEPTED", "CLEARED", "FORSAKEN"] as const;
export type QuestDisplayState = (typeof QUEST_DISPLAY_STATES)[number];

export interface QuestViewInput {
  readonly questId: string;
  readonly title: string;
  readonly progress: QuestProgressStatus | null;
  readonly availability: Availability;
  readonly campaignStatus: CampaignStatus;
  readonly requiredCriteria?: readonly string[];
  readonly isTracked?: boolean;
}

export interface QuestView {
  readonly questId: string;
  readonly title: string;
  readonly state: QuestState;
  readonly progress: QuestProgressStatus | null;
  readonly availability: Availability;
  readonly canStart: boolean;
  readonly canResume: boolean;
  readonly canComplete: boolean;
  readonly canAbandon: boolean;
  readonly displayState: QuestDisplayState;
  readonly isTracked: boolean;
  /** Readable lock reasons; empty when the quest is available. */
  readonly lockReasons: readonly string[];
}

export function displayStateFor(
  progress: QuestProgressStatus | null,
  availability: Availability,
): QuestDisplayState {
  switch (stateOf(progress)) {
    case "COMPLETED":
      return "CLEARED";
    case "ABANDONED":
      return "FORSAKEN";
    case "IN_PROGRESS":
      return "ACCEPTED";
    default:
      return isAvailable(availability) ? "READY" : "SEALED";
  }
}

export function toQuestView(input: QuestViewInput): QuestView {
  const requiredCriteria = input.requiredCriteria ?? [];
  const state = stateOf(input.progress);
  const context = {
    availability: input.availability,
    campaignStatus: input.campaignStatus,
    requiredCriteria,
  };

  // Ask the machine rather than restating its rules.
  const start = transition(state, { type: "START" }, context);
  const complete = transition(state, { type: "COMPLETE", criteriaChecked: new Set(requiredCriteria) }, context);
  const abandon = transition(state, { type: "ABANDON" }, context);

  return {
    questId: input.questId,
    title: input.title,
    state,
    progress: input.progress,
    availability: input.availability,
    canStart: state === "NOT_STARTED" && start.ok,
    canResume: state === "ABANDONED" && start.ok,
    canComplete: state === "IN_PROGRESS" && complete.ok,
    canAbandon: state === "IN_PROGRESS" && abandon.ok && !abandon.noop,
    displayState: displayStateFor(input.progress, input.availability),
    isTracked: input.isTracked ?? false,
    lockReasons: describeAvailability(input.availability),
  };
}

export function toQuestViews(inputs: readonly QuestViewInput[]): QuestView[] {
  return inputs.map(toQuestView);
}
