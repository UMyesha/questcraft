import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Availability } from "@/domain/quests/availability";
import { questSnapshot } from "@/domain/world/fixtures";
import type { WorldPatch, WorldSnapshot } from "@/domain/world/snapshot.types";
import { gameEvents } from "./bus";
import {
  selectCampaign,
  selectCharacter,
  selectMastery,
  selectQuests,
  worldStore,
} from "./worldStore";

const AVAILABLE: Availability = { kind: "AVAILABLE" };

const snapshotFor = (characterId: string, name: string, totalXp = 0, revision = 0): WorldSnapshot => ({
  revision,
  character: { id: characterId, name, level: 1, totalXp, trackedQuestId: null, hubTileX: 20, hubTileY: 18 },
  campaign: { id: `camp-${characterId}`, title: `${name}'s Path`, status: "ACTIVE" },
  quests: [questSnapshot({ questId: "q1", title: "Root", availability: AVAILABLE })],
  regions: [{ id: "r1", title: `${name}'s Meadow`, orderIndex: 0, unlocked: true }],
  skills: [{ id: "s1", name: "Focus", tier: 0, unlocked: true }],
  mastery: [{ skillId: "s1", xp: 0, rank: "NOVICE" }],
  unlockedRegionIds: ["r1"],
  unlockedSkillIds: [],
});

const patchFor = (characterId: string, revision = 1, campaignId = `camp-${characterId}`): WorldPatch => ({
  characterId,
  campaignId,
  revision,
  xp: { gained: 120, total: 120 },
  level: { before: 1, after: 2 },
  mastery: [],
  quests: [],
  regionsUnlocked: [],
  skillsUnlocked: [],
  campaignCompleted: false,
  idempotent: false,
});

describe("worldStore", () => {
  beforeEach(() => worldStore.getState().reset());

  it("starts empty", () => {
    expect(worldStore.getState().snapshot).toBeNull();
  });

  it("hydrates with the server-built snapshot", () => {
    worldStore.getState().hydrate(snapshotFor("c1", "Alice"));
    expect(selectCharacter(worldStore.getState())?.name).toBe("Alice");
    expect(selectCampaign(worldStore.getState())?.title).toBe("Alice's Path");
    expect(selectQuests(worldStore.getState())).toHaveLength(1);
  });

  it("replaces the read model deterministically on re-hydration", () => {
    worldStore.getState().hydrate(snapshotFor("c1", "Alice"));
    worldStore.getState().hydrate(snapshotFor("c2", "Bob"));

    const state = worldStore.getState();
    // No trace of the previous session may survive — not even one stale quest.
    expect(JSON.stringify(state.snapshot)).not.toContain("Alice");
    expect(selectCharacter(state)?.id).toBe("c2");
  });

  it("retains nothing after reset, so a logout cannot leak a world", () => {
    worldStore.getState().hydrate(snapshotFor("c1", "Alice"));
    worldStore.getState().reset();

    const state = worldStore.getState();
    expect(state.snapshot).toBeNull();
    expect(selectCharacter(state)).toBeNull();
    expect(selectQuests(state)).toEqual([]);
    expect(selectMastery(state)).toEqual([]);
    expect(selectCampaign(state)).toBeNull();
  });

  it("returns a stable empty array when empty, so selectors do not thrash", () => {
    expect(selectQuests(worldStore.getState())).toBe(selectQuests(worldStore.getState()));
    expect(selectMastery(worldStore.getState())).toBe(selectMastery(worldStore.getState()));
  });

  describe("applyPatch", () => {
    it("delegates to the domain and updates the read model", () => {
      worldStore.getState().hydrate(snapshotFor("c1", "Alice"));
      expect(worldStore.getState().applyPatch(patchFor("c1"))).toBe("APPLY");

      const character = selectCharacter(worldStore.getState());
      expect(character).toMatchObject({ level: 2, totalXp: 120 });
    });

    it("stays compatible with the Phase 2 idempotency guarantee", () => {
      worldStore.getState().hydrate(snapshotFor("c1", "Alice"));
      worldStore.getState().applyPatch(patchFor("c1"));
      const once = worldStore.getState().snapshot;

      // The replay carries the same revision, so it is recognised and dropped.
      expect(worldStore.getState().applyPatch(patchFor("c1"))).toBe("STALE");
      expect(worldStore.getState().snapshot).toEqual(once);
    });

    it("drops a late patch that an newer one has overtaken", () => {
      worldStore.getState().hydrate(snapshotFor("c1", "Alice"));
      // Revision 2 (a later completion: 400 XP) lands first...
      const newer = { ...patchFor("c1", 2), xp: { gained: 280, total: 400 }, level: { before: 2, after: 3 } };
      expect(worldStore.getState().applyPatch(newer)).toBe("APPLY_AND_RESYNC");
      // ...then revision 1 (120 XP) arrives late. It must not put the old total back.
      expect(worldStore.getState().applyPatch(patchFor("c1", 1))).toBe("STALE");
      expect(selectCharacter(worldStore.getState())).toMatchObject({ totalXp: 400, level: 3 });
      expect(worldStore.getState().snapshot?.revision).toBe(2);
    });

    it("drops a patch about a previous campaign", () => {
      worldStore.getState().hydrate(snapshotFor("c1", "Alice", 0, 5));
      expect(worldStore.getState().applyPatch(patchFor("c1", 9, "an-old-campaign"))).toBe("FOREIGN");
      expect(selectCharacter(worldStore.getState())?.totalXp).toBe(0);
    });

    it("refuses to hydrate a snapshot older than the one it holds", () => {
      worldStore.getState().hydrate(snapshotFor("c1", "Alice", 500, 4));
      expect(worldStore.getState().hydrate(snapshotFor("c1", "Alice", 100, 3))).toBe(false);
      expect(selectCharacter(worldStore.getState())?.totalXp).toBe(500);
      expect(worldStore.getState().hydrate(snapshotFor("c1", "Alice", 600, 4))).toBe(true);
    });

    it("refuses a patch for a different character", () => {
      worldStore.getState().hydrate(snapshotFor("c1", "Alice"));
      expect(worldStore.getState().applyPatch(patchFor("someone-else", 1, "camp-c1"))).toBe("FOREIGN");
      expect(selectCharacter(worldStore.getState())?.level).toBe(1);
    });

    it("refuses a patch before hydration", () => {
      expect(worldStore.getState().applyPatch(patchFor("c1"))).toBe("FOREIGN");
    });
  });

  describe("frame-rate isolation", () => {
    it("is not touched by movement events, so React never re-renders at 60fps", () => {
      worldStore.getState().hydrate(snapshotFor("c1", "Alice"));
      const listener = vi.fn();
      const unsubscribe = worldStore.subscribe(listener);

      // A second of play at 60fps, plus the throttled bridge events.
      for (let frame = 0; frame < 60; frame++) {
        gameEvents.emit({ type: "game:player-moved", tileX: frame % 40, tileY: 10 });
      }

      expect(listener).not.toHaveBeenCalled();
      unsubscribe();
    });

    it("notifies subscribers only when the world model actually changes", () => {
      const listener = vi.fn();
      const unsubscribe = worldStore.subscribe(listener);

      worldStore.getState().hydrate(snapshotFor("c1", "Alice"));
      expect(listener).toHaveBeenCalledTimes(1);

      worldStore.getState().applyPatch(patchFor("nobody"));
      expect(listener).toHaveBeenCalledTimes(1);

      unsubscribe();
    });
  });
});
