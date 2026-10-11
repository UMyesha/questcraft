import { describe, expect, it } from "vitest";
import type { CampaignStatus } from "../types";
import type { Availability } from "./availability";
import {
  isTerminal,
  missingCriteria,
  stateOf,
  transition,
  type QuestEvent,
  type QuestState,
  type TransitionContext,
} from "./stateMachine";

const AVAILABLE: Availability = { kind: "AVAILABLE" };
const LOCKED: Availability = { kind: "LOCKED", unmet: [{ kind: "QUEST", questId: "q1", title: "Q1" }] };

const ctx = (overrides: Partial<TransitionContext> = {}): TransitionContext => ({
  availability: AVAILABLE,
  campaignStatus: "ACTIVE",
  requiredCriteria: [],
  ...overrides,
});

const START: QuestEvent = { type: "START" };
const ABANDON: QuestEvent = { type: "ABANDON" };
const complete = (checked: string[] = []): QuestEvent => ({
  type: "COMPLETE",
  criteriaChecked: new Set(checked),
});

describe("stateOf", () => {
  it("maps the absence of a row to NOT_STARTED", () => {
    expect(stateOf(null)).toBe("NOT_STARTED");
    expect(stateOf(undefined)).toBe("NOT_STARTED");
  });

  it("passes persisted statuses straight through", () => {
    expect(stateOf("IN_PROGRESS")).toBe("IN_PROGRESS");
    expect(stateOf("COMPLETED")).toBe("COMPLETED");
    expect(stateOf("ABANDONED")).toBe("ABANDONED");
  });
});

describe("transition matrix — every state x event", () => {
  // The full cross product. Illegal cells assert the exact error code.
  const cases: Array<[QuestState, QuestEvent, string]> = [
    ["NOT_STARTED", START, "ok:IN_PROGRESS"],
    ["NOT_STARTED", complete(), "err:E_NOT_STARTED"],
    ["NOT_STARTED", ABANDON, "err:E_NOT_STARTED"],
    ["IN_PROGRESS", START, "noop:IN_PROGRESS"],
    ["IN_PROGRESS", complete(), "ok:COMPLETED"],
    ["IN_PROGRESS", ABANDON, "ok:ABANDONED"],
    ["ABANDONED", START, "ok:IN_PROGRESS"],
    ["ABANDONED", complete(), "err:E_NOT_ACCEPTED"],
    ["ABANDONED", ABANDON, "noop:ABANDONED"],
    ["COMPLETED", START, "err:E_TERMINAL"],
    ["COMPLETED", complete(), "err:E_TERMINAL"],
    ["COMPLETED", ABANDON, "err:E_TERMINAL"],
  ];

  it.each(cases)("%s + %o => %s", (state, event, expected) => {
    const result = transition(state, event, ctx());
    const actual = result.ok ? `${result.noop ? "noop" : "ok"}:${result.next}` : `err:${result.error}`;
    expect(actual).toBe(expected);
  });

  it("covers all 12 combinations", () => {
    expect(cases).toHaveLength(12);
  });
});

describe("guards", () => {
  it("refuses to start a locked quest", () => {
    expect(transition("NOT_STARTED", START, ctx({ availability: LOCKED }))).toEqual({
      ok: false,
      error: "E_LOCKED",
    });
  });

  it("re-checks availability when completing, not only when accepting", () => {
    expect(transition("IN_PROGRESS", complete(), ctx({ availability: LOCKED }))).toEqual({
      ok: false,
      error: "E_LOCKED",
    });
  });

  it.each(["DRAFT", "COMPLETED", "ARCHIVED"] as CampaignStatus[])(
    "refuses to start or complete in a %s campaign",
    (campaignStatus) => {
      expect(transition("NOT_STARTED", START, ctx({ campaignStatus }))).toEqual({
        ok: false,
        error: "E_CAMPAIGN_INACTIVE",
      });
      expect(transition("IN_PROGRESS", complete(), ctx({ campaignStatus }))).toEqual({
        ok: false,
        error: "E_CAMPAIGN_INACTIVE",
      });
    },
  );

  it("reports campaign status before availability when both fail", () => {
    const result = transition("NOT_STARTED", START, ctx({ campaignStatus: "ARCHIVED", availability: LOCKED }));
    expect(result).toEqual({ ok: false, error: "E_CAMPAIGN_INACTIVE" });
  });

  it("still lets a player abandon a quest in an inactive campaign", () => {
    expect(transition("IN_PROGRESS", ABANDON, ctx({ campaignStatus: "ARCHIVED" }))).toEqual({
      ok: true,
      next: "ABANDONED",
      noop: false,
    });
  });

  it("allows resuming an abandoned quest that is still available", () => {
    expect(transition("ABANDONED", START, ctx())).toEqual({ ok: true, next: "IN_PROGRESS", noop: false });
    expect(transition("ABANDONED", START, ctx({ availability: LOCKED }))).toEqual({
      ok: false,
      error: "E_LOCKED",
    });
  });
});

describe("acceptance criteria", () => {
  const context = ctx({ requiredCriteria: ["wrote a loop", "ran the script"] });

  it("refuses completion while criteria remain unchecked", () => {
    expect(transition("IN_PROGRESS", complete(["wrote a loop"]), context)).toEqual({
      ok: false,
      error: "E_CRITERIA_INCOMPLETE",
    });
  });

  it("completes when every required criterion is checked", () => {
    expect(transition("IN_PROGRESS", complete(["wrote a loop", "ran the script"]), context)).toEqual({
      ok: true,
      next: "COMPLETED",
      noop: false,
    });
  });

  it("ignores extra checked criteria", () => {
    expect(
      transition("IN_PROGRESS", complete(["wrote a loop", "ran the script", "extra"]), context).ok,
    ).toBe(true);
  });

  it("lists exactly what is missing", () => {
    expect(missingCriteria(["a", "b", "c"], new Set(["b"]))).toEqual(["a", "c"]);
    expect(missingCriteria([], new Set())).toEqual([]);
  });
});

describe("replays are normal, not errors", () => {
  it("treats a second accept as a no-op", () => {
    const result = transition("IN_PROGRESS", START, ctx());
    expect(result).toEqual({ ok: true, next: "IN_PROGRESS", noop: true });
  });

  it("treats a second abandon as a no-op", () => {
    expect(transition("ABANDONED", ABANDON, ctx())).toEqual({ ok: true, next: "ABANDONED", noop: true });
  });
});

describe("terminality", () => {
  it("marks only COMPLETED as terminal", () => {
    expect(isTerminal("COMPLETED")).toBe(true);
    expect(isTerminal("IN_PROGRESS")).toBe(false);
    expect(isTerminal("ABANDONED")).toBe(false);
    expect(isTerminal("NOT_STARTED")).toBe(false);
  });

  it("never transitions out of COMPLETED, even with perfect context", () => {
    for (const event of [START, ABANDON, complete()]) {
      expect(transition("COMPLETED", event, ctx()).ok).toBe(false);
    }
  });
});
