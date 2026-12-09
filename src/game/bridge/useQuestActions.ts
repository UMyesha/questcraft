"use client";

import { useCallback, useRef, useState } from "react";
import type { WorldPatch } from "@/domain/world/snapshot.types";
import {
  abandonQuestAction,
  acceptQuestAction,
  completeQuestAction,
  trackQuestAction,
} from "@/server/actions/quests";
import type { ActionResult } from "@/server/actions/types";
import { gameCommands } from "./bus";
import { resyncWorld } from "./resync";
import { patchApplied, worldStore } from "./worldStore";

/**
 * The one path a mutation takes from a click to the screen.
 *
 * The order is load-bearing and is the whole reason this lives in one place:
 *
 *   1. the server transaction commits (or it does not, and nothing happens);
 *   2. `worldStore` applies the authoritative patch, so React's read model is
 *      the server's answer rather than a guess;
 *   3. only then does Phaser get the patch, and only then does any celebration
 *      play.
 *
 * Nothing is applied optimistically. A `+120 XP` that floats before the
 * transaction commits is a lie the player may have to watch being taken back,
 * and on a replay there is no XP to float at all — the patch says
 * `idempotent: true` and the FX planner returns nothing.
 *
 * The in-flight ref makes a double-clicked Complete a single request. That is a
 * courtesy, not the guarantee: the award is keyed under a unique constraint, so
 * even two requests that both reach the database award exactly once.
 */

export interface QuestActionsState {
  readonly pendingQuestId: string | null;
  readonly error: string | null;
  readonly accept: (questId: string) => void;
  readonly abandon: (questId: string) => void;
  readonly track: (questId: string | null) => void;
  readonly complete: (questId: string, criteriaChecked: string[]) => void;
  readonly dismissError: () => void;
}

const TRACK_SENTINEL = "__track__";

export function useQuestActions(onPatch?: (patch: WorldPatch) => void): QuestActionsState {
  const [pendingQuestId, setPendingQuestId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const run = useCallback(
    (label: string, call: () => Promise<ActionResult<WorldPatch>>) => {
      // Synchronous, so a second click in the same tick cannot slip past the
      // disabled attribute before React re-renders.
      if (inFlight.current) return;
      inFlight.current = true;
      setPendingQuestId(label);
      setError(null);

      void (async () => {
        try {
          const result = await call();
          if (!result.ok) {
            setError(result.error);
            return;
          }
          // A patch older than the read model (a slow response overtaken by a
          // newer one), or one about another campaign, is dropped here — and
          // because nothing is applied, nothing is sent to Phaser and nothing
          // celebrates.
          const disposition = worldStore.getState().applyPatch(result.data);
          if (!patchApplied(disposition)) return;
          gameCommands.emit({ type: "world:patch", patch: result.data });
          onPatch?.(result.data);
          // More than one revision ahead: something else changed the world
          // too (another tab). Converge on a full read.
          if (disposition === "APPLY_AND_RESYNC") void resyncWorld().catch(() => undefined);
        } catch {
          // A network or server fault, never a rule: say so without a stack.
          setError("The Guild could not be reached.");
        } finally {
          inFlight.current = false;
          setPendingQuestId(null);
        }
      })();
    },
    [onPatch],
  );

  return {
    pendingQuestId,
    error,
    accept: useCallback(
      (questId: string) => run(questId, () => acceptQuestAction({ questId })),
      [run],
    ),
    abandon: useCallback(
      (questId: string) => run(questId, () => abandonQuestAction({ questId })),
      [run],
    ),
    track: useCallback(
      (questId: string | null) => run(questId ?? TRACK_SENTINEL, () => trackQuestAction({ questId })),
      [run],
    ),
    complete: useCallback(
      (questId: string, criteriaChecked: string[]) =>
        run(questId, () => completeQuestAction({ questId, criteriaChecked })),
      [run],
    ),
    dismissError: useCallback(() => setError(null), []),
  };
}
