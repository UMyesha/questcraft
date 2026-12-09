"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Celebration } from "@/components/overlays/Celebration";
import { OVERLAY_TITLES, OverlayBody } from "@/components/overlays/OverlayBody";
import { OverlayFrame } from "@/components/overlays/OverlayFrame";
import { hasCelebration, type WorldPatch } from "@/domain/world/snapshot.types";
import { saveHubPositionAction } from "@/server/actions/character";
import { gameCommands, gameEvents } from "./bridge/bus";
import { resyncWorld } from "./bridge/resync";
import { POSITION_PERSIST_DEBOUNCE_MS, createDebouncer, type TilePosition } from "./bridge/timing";
import type { InteractableRef } from "./bridge/types";
import { useQuestActions } from "./bridge/useQuestActions";
import { selectSnapshot, useWorld } from "./bridge/worldStore";

/**
 * The React end of the bridge.
 *
 * Phaser reports that the player interacted; this decides which overlay that
 * means, and tells Phaser to stand down while it is open. Phaser knows nothing
 * about overlays, and React knows nothing about sprites.
 *
 * It also owns the hand-off at the end of a turn-in. When a patch is worth
 * celebrating, the panel gives way to the `Celebration` banner so the world is
 * visible for the payoff, the keyboard stays with the game (so the player
 * cannot walk off mid-fanfare), and the overlay closes only once the last
 * effect reports finished.
 */
export function GameEventBridge() {
  const [focusedTarget, setFocusedTarget] = useState<InteractableRef | null>(null);
  const [celebrating, setCelebrating] = useState<WorldPatch | null>(null);
  const snapshot = useWorld(selectSnapshot);

  useEffect(
    () =>
      gameEvents.on("game:interact", (event) => {
        setCelebrating(null);
        setFocusedTarget(event.target);
      }),
    [],
  );

  // A mutation that earned a celebration swaps the panel for the banner; an
  // accept, a track or an abandon just leaves the board open and updated.
  const onPatch = useCallback((patch: WorldPatch) => {
    if (hasCelebration(patch)) setCelebrating(patch);
  }, []);
  const actions = useQuestActions(onPatch);

  const finishCelebration = useCallback(() => {
    setCelebrating(null);
    setFocusedTarget(null);
  }, []);

  // Tell Phaser to release the keyboard while an overlay is up, and to take it
  // back exactly once when the overlay closes. The celebration counts as "up".
  const isFirstRun = useRef(true);
  useEffect(() => {
    if (isFirstRun.current) {
      isFirstRun.current = false;
      if (!focusedTarget) return;
    }
    gameCommands.emit(
      focusedTarget ? { type: "ui:modal-opened" } : { type: "ui:modal-closed" },
    );
  }, [focusedTarget]);

  // Coarse position persistence: Phaser reports tiles at ~4Hz, this writes at
  // most once every few seconds.
  useEffect(() => {
    const debouncer = createDebouncer<TilePosition>(POSITION_PERSIST_DEBOUNCE_MS, (position) => {
      void saveHubPositionAction(position).catch(() => {
        /* a lost position write is not worth interrupting play for */
      });
    });
    const unsubscribe = gameEvents.on("game:player-moved", (event) =>
      debouncer.schedule({ tileX: event.tileX, tileY: event.tileY }),
    );
    const flush = () => debouncer.flush();
    window.addEventListener("pagehide", flush);

    return () => {
      unsubscribe();
      window.removeEventListener("pagehide", flush);
      // Cancel rather than flush: a pending write must never land against a
      // different session after a logout or a user switch.
      debouncer.cancel();
    };
  }, []);

  const close = useCallback(() => {
    setCelebrating(null);
    setFocusedTarget(null);
  }, []);

  // A new campaign was sealed: load the authoritative world (the new campaign,
  // the same character and hub position) and hand it to the store and Phaser,
  // then step back into town. Late responses about the old campaign are now
  // FOREIGN to the store and are dropped.
  const onForged = useCallback(() => {
    void resyncWorld()
      .catch(() => false)
      .finally(() => {
        setCelebrating(null);
        setFocusedTarget(null);
      });
  }, []);

  if (!focusedTarget || !snapshot) return null;

  // The payoff plays over the world, not over a panel covering it.
  if (celebrating) return <Celebration patch={celebrating} onDone={finishCelebration} />;

  return (
    <OverlayFrame title={OVERLAY_TITLES[focusedTarget.kind]} onClose={close}>
      <OverlayBody
        kind={focusedTarget.kind}
        snapshot={snapshot}
        onForged={onForged}
        controls={{
          pendingQuestId: actions.pendingQuestId,
          onAccept: actions.accept,
          onAbandon: actions.abandon,
          onTrack: actions.track,
          onComplete: actions.complete,
        }}
      />
      {actions.error && (
        <p className="qc-overlay__error" role="alert" data-testid="quest-error">
          {actions.error}
        </p>
      )}
    </OverlayFrame>
  );
}
