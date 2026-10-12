"use client";

import dynamic from "next/dynamic";
import type { WorldSnapshot } from "@/domain/world/snapshot.types";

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
  return (
    <>
      <GameCanvas />
      <WorldSnapshotProbe snapshot={snapshot} />
    </>
  );
}

/**
 * The server-built snapshot, parked in the DOM but not rendered.
 *
 * Phase 3 proves the snapshot reaches the client; Phase 4 replaces this with the
 * typed bridge that hydrates the Phaser world. It is deliberately not a HUD.
 */
function WorldSnapshotProbe({ snapshot }: { snapshot: WorldSnapshot }) {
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
      data-quest-count={snapshot.quests.length}
      data-available-count={snapshot.quests.filter((quest) => quest.displayState === "READY").length}
    />
  );
}
