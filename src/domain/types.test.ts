import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_STATUSES,
  QUEST_DIFFICULTIES,
  QUEST_KINDS,
  QUEST_PROGRESS_STATUSES,
  assertNever,
} from "./types";

describe("domain vocabulary", () => {
  it("persists only the three progress statuses", () => {
    // NOT_STARTED is the absence of a row; LOCKED/AVAILABLE are derived.
    expect(QUEST_PROGRESS_STATUSES).toEqual(["IN_PROGRESS", "COMPLETED", "ABANDONED"]);
    expect(QUEST_PROGRESS_STATUSES).not.toContain("NOT_STARTED");
    expect(QUEST_PROGRESS_STATUSES).not.toContain("LOCKED");
    expect(QUEST_PROGRESS_STATUSES).not.toContain("AVAILABLE");
    expect(QUEST_PROGRESS_STATUSES).not.toContain("FAILED");
  });

  it("lists campaign statuses, difficulties and kinds", () => {
    expect(CAMPAIGN_STATUSES).toContain("ACTIVE");
    expect(QUEST_DIFFICULTIES).toHaveLength(5);
    expect(QUEST_KINDS).toEqual(["STANDARD", "BOSS"]);
  });
});

describe("assertNever", () => {
  it("throws when an impossible value reaches a switch", () => {
    expect(() => assertNever("surprise" as never)).toThrow(/Unexpected value/);
  });

  it("includes a caller-supplied message and the offending value", () => {
    expect(() => assertNever("surprise" as never, "Unhandled quest event")).toThrow(
      /Unhandled quest event: "surprise"/,
    );
  });
});
