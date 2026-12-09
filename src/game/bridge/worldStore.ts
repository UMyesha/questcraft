import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import {
  applyWorldPatch,
  patchDisposition,
  shouldReplaceSnapshot,
  type PatchDisposition,
} from "@/domain/world/patch";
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
  /**
   * Replaces the read model wholesale — on load, on session change, and after a
   * new campaign is forged. Refuses a snapshot provably older than the one held,
   * and reports whether it took it.
   */
  hydrate: (snapshot: WorldSnapshot) => boolean;
  /**
   * Applies a server-computed patch if, and only if, it is newer than the read
   * model and about the same character and campaign. The disposition says what
   * happened; only APPLY / APPLY_AND_RESYNC changed anything.
   */
  applyPatch: (patch: WorldPatch) => PatchDisposition;
  /** Drops everything; no previous user's world may survive a remount. */
  reset: () => void;
}

export const worldStore = createStore<WorldStoreState>()((set, get) => ({
  snapshot: null,

  hydrate(snapshot) {
    if (!shouldReplaceSnapshot(get().snapshot, snapshot)) return false;
    set({ snapshot });
    return true;
  },

  applyPatch(patch) {
    const current = get().snapshot;
    if (!current) return "FOREIGN";
    const disposition = patchDisposition(current, patch);
    if (disposition !== "APPLY" && disposition !== "APPLY_AND_RESYNC") return disposition;
    const result = applyWorldPatch(current, patch);
    /* c8 ignore next -- patchDisposition already rejected a character mismatch */
    if (!result.ok) return "FOREIGN";
    set({ snapshot: result.value });
    return disposition;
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

/** True when a disposition means the store changed. */
export function patchApplied(disposition: PatchDisposition): boolean {
  return disposition === "APPLY" || disposition === "APPLY_AND_RESYNC";
}

export const selectQuests = (state: WorldStoreState): readonly QuestSnapshot[] =>
  state.snapshot?.quests ?? EMPTY_QUESTS;

export const selectMastery = (state: WorldStoreState): readonly MasterySnapshot[] =>
  state.snapshot?.mastery ?? EMPTY_MASTERY;

/** Stable empty arrays: a fresh [] each call would defeat selector equality. */
const EMPTY_QUESTS: readonly QuestSnapshot[] = Object.freeze([]);
const EMPTY_MASTERY: readonly MasterySnapshot[] = Object.freeze([]);
