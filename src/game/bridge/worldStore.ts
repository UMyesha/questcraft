import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { applyWorldPatch } from "@/domain/world/patch";
import type {
  CharacterSnapshot,
  MasterySnapshot,
  QuestSnapshot,
  WorldPatch,
  WorldSnapshot,
} from "@/domain/world/snapshot.types";

/**
 * The shared read model.
 *
 * A VANILLA store (`zustand/vanilla`), not the React-only flavour: Phaser lives
 * outside React and calls `getState()` / `subscribe()` directly, while React
 * reads the same store through `useWorld`. One source of truth, and zero React
 * dependency inside src/game/scenes.
 *
 * This holds STATE. Discrete occurrences ("the player pressed E") are events and
 * travel on the buses instead — modelling them as state would force a
 * clear-after-consume protocol that breaks under StrictMode replay.
 *
 * Nothing here derives game rules: `applyPatch` delegates to the Phase 2
 * `applyWorldPatch`, which is pure and idempotent.
 */
export interface WorldStoreState {
  readonly snapshot: WorldSnapshot | null;
  /** Replaces the read model wholesale — used on load and on session change. */
  hydrate: (snapshot: WorldSnapshot) => void;
  /** Applies a server-computed patch. Returns false if it does not apply. */
  applyPatch: (patch: WorldPatch) => boolean;
  /** Drops everything; no previous user's world may survive a remount. */
  reset: () => void;
}

export const worldStore = createStore<WorldStoreState>()((set, get) => ({
  snapshot: null,

  hydrate(snapshot) {
    set({ snapshot });
  },

  applyPatch(patch) {
    const current = get().snapshot;
    if (!current) return false;
    const result = applyWorldPatch(current, patch);
    if (!result.ok) return false;
    set({ snapshot: result.value });
    return true;
  },

  reset() {
    set({ snapshot: null });
  },
}));

/** React-side selector hook. The only React-aware export in this module. */
export function useWorld<T>(selector: (state: WorldStoreState) => T): T {
  return useStore(worldStore, selector);
}

export const selectSnapshot = (state: WorldStoreState): WorldSnapshot | null => state.snapshot;

export const selectCharacter = (state: WorldStoreState): CharacterSnapshot | null =>
  state.snapshot?.character ?? null;

export const selectCampaign = (state: WorldStoreState) => state.snapshot?.campaign ?? null;

export const selectQuests = (state: WorldStoreState): readonly QuestSnapshot[] =>
  state.snapshot?.quests ?? EMPTY_QUESTS;

export const selectMastery = (state: WorldStoreState): readonly MasterySnapshot[] =>
  state.snapshot?.mastery ?? EMPTY_MASTERY;

/** Stable empty arrays: a fresh [] each call would defeat selector equality. */
const EMPTY_QUESTS: readonly QuestSnapshot[] = Object.freeze([]);
const EMPTY_MASTERY: readonly MasterySnapshot[] = Object.freeze([]);
