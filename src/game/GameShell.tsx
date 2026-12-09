"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { WorldSnapshot } from "@/domain/world/snapshot.types";
import { gameCommands } from "./bridge/bus";
import { selectSnapshot, useWorld, worldStore } from "./bridge/worldStore";
import { isDebugHandleEnabled } from "./debugHandle";
import { GameEventBridge } from "./GameEventBridge";

/**
 * Client boundary for the game. Phaser touches `window` at import time and is
 * ~1MB, so the canvas is loaded dynamically with ssr:false — which Next 15 only
 * permits inside a Client Component, hence this shell between the page and the
 * canvas.
 */
const GameCanvas = dynamic(() => import("./GameCanvas"), {
  ssr: false,
  loading: () => <div className="qc-stage" role="status" aria-label="Opening the gates…" />,
});

export function GameShell({ snapshot }: { snapshot: WorldSnapshot }) {
  // Hydrate during the first render, BEFORE the canvas mounts, so the scene can
  // read the persisted hub position the moment it boots.
  useState(() => worldStore.getState().hydrate(snapshot));

  useEffect(() => {
    worldStore.getState().hydrate(snapshot);
    gameCommands.emit({ type: "world:snapshot", snapshot });
    // Leaving the page drops the world: no previous session's snapshot may
    // survive into the next one.
    return () => worldStore.getState().reset();
  }, [snapshot]);

  return (
    <>
      <GameCanvas />
      <GameEventBridge />
      <WorldSnapshotProbe snapshot={snapshot} />
    </>
  );
}

/**
 * An E2E-only inspection hook, gated by the same NEXT_PUBLIC_E2E flag as the
 * debug handle (D-007). Ordinary development and production builds compile this
 * away entirely and ship no hidden copy of the snapshot.
 *
 * It exposes only presentational world values — never credentials, tokens, or
 * server-only metadata.
 */
function WorldSnapshotProbe({ snapshot: initial }: { snapshot: WorldSnapshot }) {
  // The store, not the page prop: after a forge the world is re-read in place.
  const snapshot = useWorld(selectSnapshot) ?? initial;
  if (!isDebugHandleEnabled()) return null;
  return (
    <div
      hidden
      data-testid="world-snapshot"
      data-character-name={snapshot.character.name}
      data-character-level={snapshot.character.level}
      data-total-xp={snapshot.character.totalXp}
      data-hub-tile-x={snapshot.character.hubTileX}
      data-hub-tile-y={snapshot.character.hubTileY}
      data-campaign-title={snapshot.campaign?.title ?? ""}
      data-campaign-status={snapshot.campaign?.status ?? ""}
      data-revision={snapshot.revision}
      data-quest-count={snapshot.quests.length}
      data-available-count={snapshot.quests.filter((quest) => quest.displayState === "READY").length}
    />
  );
}
