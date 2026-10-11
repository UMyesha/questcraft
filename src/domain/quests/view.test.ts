import { describe, expect, it } from "vitest";
import type { Availability } from "./availability";
import { QUEST_DISPLAY_STATES, displayStateFor, toQuestView, toQuestViews, type QuestViewInput } from "./view";

const AVAILABLE: Availability = { kind: "AVAILABLE" };
const LOCKED: Availability = {
  kind: "LOCKED",
  unmet: [{ kind: "QUEST", questId: "q1", title: "Variables & Types" }],
};

const view = (overrides: Partial<QuestViewInput> = {}) =>
  toQuestView({
    questId: "q2",
    title: "Loops",
    progress: null,
    availability: AVAILABLE,
    campaignStatus: "ACTIVE",
    ...overrides,
  });

describe("displayStateFor", () => {
  it("uses the game's vocabulary for every combination", () => {
    expect(displayStateFor(null, AVAILABLE)).toBe("READY");
    expect(displayStateFor(null, LOCKED)).toBe("SEALED");
    expect(displayStateFor("IN_PROGRESS", AVAILABLE)).toBe("ACCEPTED");
    expect(displayStateFor("COMPLETED", AVAILABLE)).toBe("CLEARED");
    expect(displayStateFor("ABANDONED", AVAILABLE)).toBe("FORSAKEN");
  });

  it("lets progress win over availability once a quest has been touched", () => {
    // A completed quest stays CLEARED even if its prerequisites were edited away.
    expect(displayStateFor("COMPLETED", LOCKED)).toBe("CLEARED");
    expect(displayStateFor("IN_PROGRESS", LOCKED)).toBe("ACCEPTED");
    expect(displayStateFor("ABANDONED", LOCKED)).toBe("FORSAKEN");
  });

  it("only ever returns a known display state", () => {
    expect(QUEST_DISPLAY_STATES).toContain(displayStateFor(null, AVAILABLE));
  });
});

describe("affordances follow the state machine", () => {
  it("offers accept on an available, unstarted quest", () => {
    expect(view()).toMatchObject({ canStart: true, canResume: false, canComplete: false, canAbandon: false });
  });

  it("offers nothing on a sealed quest", () => {
    expect(view({ availability: LOCKED })).toMatchObject({ canStart: false, canComplete: false });
  });

  it("offers complete and abandon on an accepted quest", () => {
    expect(view({ progress: "IN_PROGRESS" })).toMatchObject({
      canStart: false,
      canComplete: true,
      canAbandon: true,
    });
  });

  it("offers resume, not start, on an abandoned quest", () => {
    expect(view({ progress: "ABANDONED" })).toMatchObject({ canStart: false, canResume: true });
  });

  it("offers nothing at all on a cleared quest", () => {
    expect(view({ progress: "COMPLETED" })).toMatchObject({
      canStart: false,
      canResume: false,
      canComplete: false,
      canAbandon: false,
    });
  });

  it("withdraws every entry affordance when the campaign is not active", () => {
    expect(view({ campaignStatus: "ARCHIVED" }).canStart).toBe(false);
    expect(view({ progress: "IN_PROGRESS", campaignStatus: "COMPLETED" }).canComplete).toBe(false);
  });

  it("still offers complete when criteria exist — the checklist is a UI-time check", () => {
    expect(view({ progress: "IN_PROGRESS", requiredCriteria: ["a", "b"] }).canComplete).toBe(true);
  });
});

describe("quest view shape", () => {
  it("carries readable lock reasons", () => {
    expect(view({ availability: LOCKED }).lockReasons).toEqual(["Complete “Variables & Types”"]);
    expect(view().lockReasons).toEqual([]);
  });

  it("maps absence of progress to NOT_STARTED", () => {
    expect(view()).toMatchObject({ state: "NOT_STARTED", progress: null });
  });

  it("reports tracking as a selection, never as a state", () => {
    expect(view({ isTracked: true })).toMatchObject({ isTracked: true, state: "NOT_STARTED" });
    expect(view().isTracked).toBe(false);
  });

  it("maps a list in order", () => {
    const views = toQuestViews([
      { questId: "a", title: "A", progress: null, availability: AVAILABLE, campaignStatus: "ACTIVE" },
      { questId: "b", title: "B", progress: "COMPLETED", availability: AVAILABLE, campaignStatus: "ACTIVE" },
    ]);
    expect(views.map((entry) => entry.questId)).toEqual(["a", "b"]);
    expect(views.map((entry) => entry.displayState)).toEqual(["READY", "CLEARED"]);
  });
});
