"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { OVERLAY_TITLES, OverlayBody } from "@/components/overlays/OverlayBody";
import { OverlayFrame } from "@/components/overlays/OverlayFrame";
import { saveHubPositionAction } from "@/server/actions/character";
import { gameCommands, gameEvents } from "./bridge/bus";
import { POSITION_PERSIST_DEBOUNCE_MS, createDebouncer, type TilePosition } from "./bridge/timing";
import type { InteractableRef } from "./bridge/types";
import { selectSnapshot, useWorld } from "./bridge/worldStore";

/**
 * The React end of the bridge.
 *
 * Phaser reports that the player interacted; this decides which overlay that
 * means, and tells Phaser to stand down while it is open. Phaser knows nothing
 * about overlays, and React knows nothing about sprites.
 */
export function GameEventBridge() {
  const [focusedTarget, setFocusedTarget] = useState<InteractableRef | null>(null);
  const snapshot = useWorld(selectSnapshot);

  useEffect(() => gameEvents.on("game:interact", (event) => setFocusedTarget(event.target)), []);

  // Tell Phaser to release the keyboard while an overlay is up, and to take it
  // back exactly once when the overlay closes.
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

  const close = useCallback(() => setFocusedTarget(null), []);

  if (!focusedTarget || !snapshot) return null;
  return (
    <OverlayFrame title={OVERLAY_TITLES[focusedTarget.kind]} onClose={close}>
      <OverlayBody kind={focusedTarget.kind} snapshot={snapshot} />
    </OverlayFrame>
  );
}
