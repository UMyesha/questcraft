/**
 * Camera scroll maths — pure, so the pixel-perfect rule is testable.
 *
 * Lerped follow produces fractional scroll, and fractional scroll shears
 * tilemaps even when `roundPixels` is on for sprites. Every scroll value is
 * therefore snapped to whole pixels before it reaches the renderer, and clamped
 * so the camera never shows the void outside the map.
 */

export interface CameraInput {
  /** Centre of interest, usually the player's position in world pixels. */
  readonly targetX: number;
  readonly targetY: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly worldWidth: number;
  readonly worldHeight: number;
}

export interface CameraScroll {
  readonly scrollX: number;
  readonly scrollY: number;
}

export function clampScroll(value: number, viewport: number, world: number): number {
  // A world smaller than the viewport can only be centred, never scrolled.
  if (world <= viewport) return Math.round((world - viewport) / 2);
  return Math.min(Math.max(value, 0), world - viewport);
}

/** Integer-snapped, clamped scroll that centres the target where possible. */
export function computeCameraScroll(input: CameraInput): CameraScroll {
  const rawX = input.targetX - input.viewportWidth / 2;
  const rawY = input.targetY - input.viewportHeight / 2;
  return {
    scrollX: Math.round(clampScroll(rawX, input.viewportWidth, input.worldWidth)),
    scrollY: Math.round(clampScroll(rawY, input.viewportHeight, input.worldHeight)),
  };
}

/** Snap an already-computed scroll (e.g. Phaser's lerped follow) to whole pixels. */
export function snapScroll({ scrollX, scrollY }: CameraScroll): CameraScroll {
  return { scrollX: Math.round(scrollX), scrollY: Math.round(scrollY) };
}
