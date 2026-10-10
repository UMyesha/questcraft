"use client";

import dynamic from "next/dynamic";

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

export function GameShell() {
  return <GameCanvas />;
}
