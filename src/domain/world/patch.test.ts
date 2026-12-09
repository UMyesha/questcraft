import { describe, expect, it } from "vitest";
import type { Availability } from "../quests/availability";
import { questSnapshot } from "./fixtures";
import { applyWorldPatch } from "./patch";
import { emptyPatch, hasCelebration, levelUpIn, type WorldPatch, type WorldSnapshot } from "./snapshot.types";

const AVAILABLE: Availability = { kind: "AVAILABLE" };
const LOCKED: Availability = {
  kind: "LOCKED",
  unmet: [{ kind: "QUEST", questId: "q1", title: "Variables & Types" }],
};

const snapshot = (): WorldSnapshot => ({
  revision: 3,
  character: { id: "c1", name: "Hero", level: 2, totalXp: 150, trackedQuestId: "q1", hubTileX: 20, hubTileY: 18 },
  campaign: { id: "camp1", title: "The Python Path", status: "ACTIVE" },
  quests: [
    questSnapshot(
      { questId: "q1", title: "Variables & Types", progress: "IN_PROGRESS", acceptanceCriteria: ["read it"] },
      { trackedQuestId: "q1" },
    ),
    questSnapshot({ questId: "q2", title: "Loops", kind: "BOSS", availability: LOCKED }, { trackedQuestId: "q1" }),
  ],
  regions: [
    { id: "r1", title: "Forgotten Syntax", orderIndex: 0, unlocked: true },
    { id: "r2", title: "Data Caverns", orderIndex: 1, unlocked: false },
  ],
  skills: [
    { id: "python", name: "Serpent Syntax", tier: 0, unlocked: true },
    { id: "async", name: "Flow Weaving", tier: 1, unlocked: false },
  ],
  mastery: [{ skillId: "python", xp: 60, rank: "NOVICE" }],
  unlockedRegionIds: ["r1"],
  unlockedSkillIds: ["python"],
});

const patch = (overrides: Partial<WorldPatch> = {}): WorldPatch => ({
  characterId: "c1",
  campaignId: "camp1",
  revision: 4,
  xp: { gained: 120, total: 270 },
  level: { before: 2, after: 3 },
  mastery: [{ skillId: "python", xp: 120, rank: "NOVICE", rankChanged: false }],
  quests: [
    { questId: "q1", progress: "COMPLETED", availability: AVAILABLE },
    { questId: "q2", progress: null, availability: AVAILABLE },
  ],
  regionsUnlocked: ["r2"],
  skillsUnlocked: [],
  campaignCompleted: false,
  idempotent: false,
  ...overrides,
});

const unwrap = (result: ReturnType<typeof applyWorldPatch>): WorldSnapshot => {
  if (!result.ok) throw new Error(`expected ok, got ${result.error}`);
  return result.value;
};

describe("applyWorldPatch", () => {
  it("applies absolute XP and level values", () => {
    const next = unwrap(applyWorldPatch(snapshot(), patch()));
    expect(next.character).toMatchObject({ level: 3, totalXp: 270 });
  });

  it("updates quest progress, availability and display state together", () => {
    const next = unwrap(applyWorldPatch(snapshot(), patch()));
    expect(next.quests[0]).toMatchObject({ questId: "q1", progress: "COMPLETED", displayState: "CLEARED" });
    expect(next.quests[1]).toMatchObject({ questId: "q2", progress: null, displayState: "READY" });
  });

  it("merges mastery by skill and appends unknown skills", () => {
    const next = unwrap(
      applyWorldPatch(
        snapshot(),
        patch({
          mastery: [
            { skillId: "python", xp: 300, rank: "APPRENTICE", rankChanged: true },
            { skillId: "testing", xp: 60, rank: "NOVICE", rankChanged: false },
          ],
        }),
      ),
    );
    expect(next.mastery).toEqual([
      { skillId: "python", xp: 300, rank: "APPRENTICE" },
      { skillId: "testing", xp: 60, rank: "NOVICE" },
    ]);
  });

  it("unions unlocked regions and skills without duplicating", () => {
    const next = unwrap(applyWorldPatch(snapshot(), patch({ regionsUnlocked: ["r1", "r2"], skillsUnlocked: ["async"] })));
    expect(next.unlockedRegionIds).toEqual(["r1", "r2"]);
    expect(next.unlockedSkillIds).toEqual(["python", "async"]);
  });

  it("completes the campaign only when the patch says so", () => {
    expect(unwrap(applyWorldPatch(snapshot(), patch())).campaign?.status).toBe("ACTIVE");
    expect(unwrap(applyWorldPatch(snapshot(), patch({ campaignCompleted: true }))).campaign?.status).toBe("COMPLETED");
  });

  it("leaves the tracked quest alone unless the patch carries one", () => {
    expect(unwrap(applyWorldPatch(snapshot(), patch())).character.trackedQuestId).toBe("q1");
    expect(unwrap(applyWorldPatch(snapshot(), patch({ trackedQuestId: "q2" }))).character.trackedQuestId).toBe("q2");
    expect(unwrap(applyWorldPatch(snapshot(), patch({ trackedQuestId: null }))).character.trackedQuestId).toBeNull();
  });

  it("ignores quests the snapshot does not know about", () => {
    const next = unwrap(
      applyWorldPatch(snapshot(), patch({ quests: [{ questId: "ghost", progress: "COMPLETED", availability: AVAILABLE }] })),
    );
    expect(next.quests.map((quest) => quest.questId)).toEqual(["q1", "q2"]);
  });

  it("rejects a patch for a different character", () => {
    expect(applyWorldPatch(snapshot(), patch({ characterId: "other" }))).toEqual({
      ok: false,
      error: "E_PATCH_CHARACTER_MISMATCH",
    });
  });
});

describe("idempotency", () => {
  it("produces an identical snapshot when replayed", () => {
    const once = unwrap(applyWorldPatch(snapshot(), patch()));
    const twice = unwrap(applyWorldPatch(once, patch()));
    expect(twice).toEqual(once);
  });

  it("is idempotent for unlocks, which are set unions", () => {
    const first = unwrap(applyWorldPatch(snapshot(), patch({ regionsUnlocked: ["r2"], skillsUnlocked: ["async"] })));
    const second = unwrap(applyWorldPatch(first, patch({ regionsUnlocked: ["r2"], skillsUnlocked: ["async"] })));
    expect(second.unlockedRegionIds).toEqual(["r1", "r2"]);
    expect(second.unlockedSkillIds).toEqual(["python", "async"]);
  });

  it("is idempotent for campaign completion", () => {
    const first = unwrap(applyWorldPatch(snapshot(), patch({ campaignCompleted: true })));
    expect(unwrap(applyWorldPatch(first, patch({ campaignCompleted: true })))).toEqual(first);
  });

  it("marks a region unlocked when the patch unlocks it", () => {
    const next = unwrap(applyWorldPatch(snapshot(), patch({ regionsUnlocked: ["r2"] })));
    expect(next.regions.map((region) => region.unlocked)).toEqual([true, true]);
  });

  it("marks a skill unlocked when the patch unlocks it", () => {
    const next = unwrap(applyWorldPatch(snapshot(), patch({ skillsUnlocked: ["async"] })));
    expect(next.skills.find((skill) => skill.id === "async")?.unlocked).toBe(true);
  });

  it("leaves regions and skills alone when the patch unlocks nothing", () => {
    const base = snapshot();
    const next = unwrap(applyWorldPatch(base, patch({ regionsUnlocked: [], skillsUnlocked: [] })));
    expect(next.regions).toEqual(base.regions);
    expect(next.skills).toEqual(base.skills);
  });

  it("keeps unlocking monotonic, so replaying a patch changes nothing", () => {
    const first = unwrap(applyWorldPatch(snapshot(), patch({ regionsUnlocked: ["r2"], skillsUnlocked: ["async"] })));
    const second = unwrap(applyWorldPatch(first, patch({ regionsUnlocked: ["r2"], skillsUnlocked: ["async"] })));
    expect(second).toEqual(first);
  });

  it("preserves the hub position, which no patch carries", () => {
    const next = unwrap(applyWorldPatch(snapshot(), patch()));
    expect([next.character.hubTileX, next.character.hubTileY]).toEqual([20, 18]);
  });

  it("never mutates the input snapshot", () => {
    const original = snapshot();
    const copy = structuredClone(original);
    applyWorldPatch(original, patch());
    expect(original).toEqual(copy);
  });

  it("applies an empty patch as a no-op apart from the absolute values it restates", () => {
    const base = snapshot();
    const next = unwrap(applyWorldPatch(base, emptyPatch("c1", base.character.level, base.character.totalXp)));
    expect(next).toEqual(base);
  });
});

describe("patch helpers", () => {
  it("detects a level up", () => {
    expect(levelUpIn(patch())).toBe(true);
    expect(levelUpIn(patch({ level: { before: 3, after: 3 } }))).toBe(false);
  });

  it("suppresses celebration for a replay", () => {
    expect(hasCelebration(patch())).toBe(true);
    expect(hasCelebration(patch({ idempotent: true }))).toBe(false);
  });

  it("celebrates rank ups, unlocks and campaign completion", () => {
    const quiet = patch({ xp: { gained: 0, total: 150 }, level: { before: 2, after: 2 }, mastery: [], regionsUnlocked: [] });
    expect(hasCelebration(quiet)).toBe(false);
    expect(hasCelebration({ ...quiet, regionsUnlocked: ["r2"] })).toBe(true);
    expect(hasCelebration({ ...quiet, skillsUnlocked: ["async"] })).toBe(true);
    expect(hasCelebration({ ...quiet, campaignCompleted: true })).toBe(true);
    expect(
      hasCelebration({ ...quiet, mastery: [{ skillId: "python", xp: 300, rank: "APPRENTICE", rankChanged: true }] }),
    ).toBe(true);
  });

  it("leaves mastery the patch does not mention untouched", () => {
    const base: WorldSnapshot = {
      ...snapshot(),
      mastery: [
        { skillId: "python", xp: 60, rank: "NOVICE" },
        { skillId: "testing", xp: 10, rank: "NOVICE" },
      ],
    };
    const next = unwrap(
      applyWorldPatch(base, patch({ mastery: [{ skillId: "python", xp: 300, rank: "APPRENTICE", rankChanged: true }] })),
    );
    expect(next.mastery).toEqual([
      { skillId: "python", xp: 300, rank: "APPRENTICE" },
      { skillId: "testing", xp: 10, rank: "NOVICE" },
    ]);
  });

  it("leaves quests and mastery alone when the patch carries none", () => {
    const base = snapshot();
    const next = unwrap(applyWorldPatch(base, patch({ quests: [], mastery: [] })));
    expect(next.quests).toEqual(base.quests);
    expect(next.mastery).toEqual(base.mastery);
  });

  it("keeps a campaign-less snapshot campaign-less", () => {
    const base: WorldSnapshot = { ...snapshot(), campaign: null };
    expect(unwrap(applyWorldPatch(base, patch({ campaignCompleted: true }))).campaign).toBeNull();
  });

  it("builds an empty patch that changes nothing", () => {
    const blank = emptyPatch("c1", 4, 900);
    expect(blank).toMatchObject({ characterId: "c1", idempotent: true, campaignCompleted: false });
    expect(levelUpIn(blank)).toBe(false);
    expect(hasCelebration(blank)).toBe(false);
  });
});
