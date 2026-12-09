import { describe, expect, it } from "vitest";
import type { Availability } from "@/domain/quests/availability";
import type { WorldPatch } from "@/domain/world/snapshot.types";
import { lastFxKind, planFx } from "./patchApply";

const AVAILABLE: Availability = { kind: "AVAILABLE" };
const LOCKED: Availability = {
  kind: "LOCKED",
  unmet: [{ kind: "QUEST", questId: "q-other", title: "Something Else" }],
};

const patch = (overrides: Partial<WorldPatch> = {}): WorldPatch => ({
  characterId: "c1",
  campaignId: "camp1",
  revision: 1,
  xp: { gained: 120, total: 120 },
  level: { before: 1, after: 1 },
  mastery: [],
  quests: [],
  regionsUnlocked: [],
  skillsUnlocked: [],
  campaignCompleted: false,
  idempotent: false,
  ...overrides,
});

describe("planFx", () => {
  it("plans nothing at all for a replay", () => {
    // The state still applies; the celebration does not. This is the single most
    // important line in the file: a second fanfare for one quest is visible.
    const replay = patch({
      idempotent: true,
      xp: { gained: 120, total: 120 },
      level: { before: 1, after: 2 },
      mastery: [{ skillId: "s1", xp: 120, rank: "APPRENTICE", rankChanged: true }],
      quests: [{ questId: "q1", progress: "COMPLETED", availability: AVAILABLE }],
      campaignCompleted: true,
    });
    expect(planFx(replay)).toEqual([]);
    expect(lastFxKind(replay)).toBeNull();
  });

  it("plans nothing when nothing happened", () => {
    expect(planFx(patch({ xp: { gained: 0, total: 0 } }))).toEqual([]);
  });

  it("floats the XP it actually gained", () => {
    expect(planFx(patch({ xp: { gained: 250, total: 370 } }))).toEqual([
      { kind: "XP_GAIN", amount: 250, total: 370 },
    ]);
  });

  it("marks the completed quest before anything else", () => {
    const steps = planFx(
      patch({ quests: [{ questId: "q1", progress: "COMPLETED", availability: AVAILABLE }] }),
    );
    expect(steps[0]).toEqual({ kind: "QUEST_COMPLETE", questIds: ["q1"] });
    expect(steps[1]).toMatchObject({ kind: "XP_GAIN" });
  });

  it("celebrates only ranks that actually changed", () => {
    const steps = planFx(
      patch({
        xp: { gained: 0, total: 0 },
        mastery: [
          { skillId: "s1", xp: 310, rank: "APPRENTICE", rankChanged: true },
          { skillId: "s2", xp: 40, rank: "NOVICE", rankChanged: false },
        ],
      }),
    );
    expect(steps).toEqual([{ kind: "SKILL_RANK_UP", skillId: "s1", rank: "APPRENTICE" }]);
  });

  it("pings quests the completion newly opened, but not ones still sealed", () => {
    const steps = planFx(
      patch({
        xp: { gained: 0, total: 0 },
        quests: [
          { questId: "opened", progress: null, availability: AVAILABLE },
          { questId: "still-sealed", progress: null, availability: LOCKED },
        ],
      }),
    );
    expect(steps).toEqual([{ kind: "QUEST_READY", questIds: ["opened"] }]);
  });

  it("does not ping a quest that is available but already accepted", () => {
    const steps = planFx(
      patch({
        xp: { gained: 0, total: 0 },
        quests: [{ questId: "mine", progress: "IN_PROGRESS", availability: AVAILABLE }],
      }),
    );
    expect(steps).toEqual([]);
  });

  it("puts the level-up takeover last, after the small beats", () => {
    const steps = planFx(
      patch({
        level: { before: 2, after: 3 },
        mastery: [{ skillId: "s1", xp: 310, rank: "APPRENTICE", rankChanged: true }],
        quests: [
          { questId: "q1", progress: "COMPLETED", availability: AVAILABLE },
          { questId: "q2", progress: null, availability: AVAILABLE },
        ],
      }),
    );
    expect(steps.map((step) => step.kind)).toEqual([
      "QUEST_COMPLETE",
      "XP_GAIN",
      "SKILL_RANK_UP",
      "QUEST_READY",
      "LEVEL_UP",
    ]);
  });

  it("does not plan a level-up when the level did not change", () => {
    const steps = planFx(patch({ level: { before: 4, after: 4 } }));
    expect(steps.some((step) => step.kind === "LEVEL_UP")).toBe(false);
  });

  it("ends with the campaign fanfare when the campaign was cleared", () => {
    const steps = planFx(patch({ level: { before: 9, after: 10 }, campaignCompleted: true }));
    expect(steps[steps.length - 1]).toEqual({ kind: "CAMPAIGN_CLEARED" });
  });

  it("plans no region choreography — that is Phase 7", () => {
    const steps = planFx(patch({ regionsUnlocked: ["r2"], skillsUnlocked: ["s9"] }));
    expect(steps.map((step) => step.kind)).toEqual(["XP_GAIN"]);
  });

  it("plans nothing for an accept, and nothing for an abandon", () => {
    const accepted = patch({
      xp: { gained: 0, total: 0 },
      quests: [{ questId: "q1", progress: "IN_PROGRESS", availability: AVAILABLE }],
      trackedQuestId: "q1",
    });
    const abandoned = patch({
      xp: { gained: 0, total: 0 },
      quests: [{ questId: "q1", progress: "ABANDONED", availability: AVAILABLE }],
      trackedQuestId: null,
    });
    expect(planFx(accepted)).toEqual([]);
    expect(planFx(abandoned)).toEqual([]);
  });

  it("is deterministic", () => {
    const input = patch({ level: { before: 1, after: 2 } });
    expect(planFx(input)).toEqual(planFx(input));
  });
});

describe("lastFxKind", () => {
  it("names the effect React should wait for before closing the overlay", () => {
    expect(lastFxKind(patch())).toBe("XP_GAIN");
    expect(lastFxKind(patch({ level: { before: 1, after: 2 } }))).toBe("LEVEL_UP");
    expect(lastFxKind(patch({ campaignCompleted: true }))).toBe("CAMPAIGN_CLEARED");
  });

  it("is null when there is nothing to wait for", () => {
    expect(lastFxKind(patch({ xp: { gained: 0, total: 0 } }))).toBeNull();
    expect(lastFxKind(patch({ idempotent: true }))).toBeNull();
  });
});
