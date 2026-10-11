/**
 * Quest progress state machine.
 *
 * Two orthogonal axes keep the model honest:
 *   Availability (derived)  — LOCKED / AVAILABLE, from the prerequisite graph
 *   Progress    (persisted) — IN_PROGRESS / COMPLETED / ABANDONED
 *
 * `NOT_STARTED` is the ABSENCE of a progress row; it exists here as a state value
 * but is never written. A 120-quest campaign therefore starts with zero progress
 * rows. "Which quest am I tracking" is a selection on the character, not a state.
 *
 * `COMPLETED` is terminal: un-completing is not a rollback but a compensating
 * operation that preserves the ledger, and it is out of scope for now.
 *
 * Replays are normal, not errors: starting an already-started quest returns
 * `noop: true` so a double-clicked Accept is not a failure.
 */
import { assertNever, type CampaignStatus, type QuestProgressStatus } from "../types";
import { isAvailable, type Availability } from "./availability";

export type QuestState = QuestProgressStatus | "NOT_STARTED";

/** The absence of a progress row IS "not started". */
export function stateOf(progress: QuestProgressStatus | null | undefined): QuestState {
  return progress ?? "NOT_STARTED";
}

export type QuestEvent =
  | { readonly type: "START" }
  | { readonly type: "COMPLETE"; readonly criteriaChecked: ReadonlySet<string> }
  | { readonly type: "ABANDON"; readonly reason?: string };

export const TRANSITION_ERRORS = [
  "E_TERMINAL",
  "E_NOT_STARTED",
  "E_NOT_ACCEPTED",
  "E_LOCKED",
  "E_CRITERIA_INCOMPLETE",
  "E_CAMPAIGN_INACTIVE",
] as const;
export type TransitionError = (typeof TRANSITION_ERRORS)[number];

export interface TransitionContext {
  readonly availability: Availability;
  readonly campaignStatus: CampaignStatus;
  readonly requiredCriteria: readonly string[];
}

export type TransitionResult =
  | { readonly ok: true; readonly next: QuestProgressStatus; readonly noop: boolean }
  | { readonly ok: false; readonly error: TransitionError };

const allow = (next: QuestProgressStatus, noop = false): TransitionResult => ({ ok: true, next, noop });
const deny = (error: TransitionError): TransitionResult => ({ ok: false, error });

/** Guards shared by accepting and turning in a quest. */
function entryGuards(context: TransitionContext): TransitionResult | null {
  if (context.campaignStatus !== "ACTIVE") return deny("E_CAMPAIGN_INACTIVE");
  if (!isAvailable(context.availability)) return deny("E_LOCKED");
  return null;
}

export function missingCriteria(
  required: readonly string[],
  checked: ReadonlySet<string>,
): string[] {
  return required.filter((criterion) => !checked.has(criterion));
}

export function transition(
  current: QuestState,
  event: QuestEvent,
  context: TransitionContext,
): TransitionResult {
  switch (current) {
    case "COMPLETED":
      // Terminal in every direction.
      return deny("E_TERMINAL");

    case "NOT_STARTED":
      switch (event.type) {
        case "START":
          return entryGuards(context) ?? allow("IN_PROGRESS");
        case "COMPLETE":
          // Accepting before turning in keeps the ledger honest.
          return deny("E_NOT_STARTED");
        case "ABANDON":
          return deny("E_NOT_STARTED");
        /* v8 ignore next 2 -- compile-time exhaustiveness guard, unreachable at runtime */
        default:
          return assertNever(event);
      }

    case "ABANDONED":
      switch (event.type) {
        case "START":
          return entryGuards(context) ?? allow("IN_PROGRESS");
        case "COMPLETE":
          return deny("E_NOT_ACCEPTED");
        case "ABANDON":
          return allow("ABANDONED", true);
        /* v8 ignore next 2 -- compile-time exhaustiveness guard, unreachable at runtime */
        default:
          return assertNever(event);
      }

    case "IN_PROGRESS":
      switch (event.type) {
        case "START":
          return allow("IN_PROGRESS", true);
        case "ABANDON":
          return allow("ABANDONED");
        case "COMPLETE": {
          // Availability is re-checked here, not only at accept time.
          const guard = entryGuards(context);
          if (guard) return guard;
          if (missingCriteria(context.requiredCriteria, event.criteriaChecked).length > 0) {
            return deny("E_CRITERIA_INCOMPLETE");
          }
          return allow("COMPLETED");
        }
        /* v8 ignore next 2 -- compile-time exhaustiveness guard, unreachable at runtime */
        default:
          return assertNever(event);
      }

    /* v8 ignore next 2 -- compile-time exhaustiveness guard, unreachable at runtime */
    default:
      return assertNever(current);
  }
}

export function isTerminal(state: QuestState): boolean {
  return state === "COMPLETED";
}
