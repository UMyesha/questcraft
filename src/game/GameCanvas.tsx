"use client";

import { useEffect, useRef } from "react";
import { gameHost } from "./GameHost";
import { canvasCssSize } from "./resolution";

/**
 * Mounts the Phaser canvas and keeps its CSS size an exact integer multiple of
 * the 320x180 backing store. The backing store itself never changes, so the
 * browser's nearest-neighbour upscale stays pixel-exact at any window size.
 */
export default function GameCanvas() {
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    // Synchronous acquire/release: GameHost refcounts these, so React 19
    // StrictMode's mount → cleanup → mount still yields exactly one game.
    gameHost.acquire(stage);

    const applyZoom = (): void => {
      const canvas = stage.querySelector("canvas");
      if (!canvas) return;
      const { width, height } = canvasCssSize(stage.clientWidth, stage.clientHeight);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    void gameHost.whenReady().then(applyZoom);
    const observer = new ResizeObserver(applyZoom);
    observer.observe(stage);
    stage.focus();

    return () => {
      observer.disconnect();
      gameHost.release();
    };
  }, []);

  return (
    <div
      ref={stageRef}
      className="qc-stage"
      // Keyboard input is bound to this element rather than window, so it must
      // be focusable for WASD/arrows to reach the game.
      tabIndex={0}
      role="application"
      aria-label="QuestCraft — Guild Town"
      onPointerDown={(event) => event.currentTarget.focus()}
    />
  );
}
