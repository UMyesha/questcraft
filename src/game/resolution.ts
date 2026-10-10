/**
 * The pixel-perfect rendering contract (docs/PLAN.md §E).
 *
 * The canvas backing store is fixed at 320x180 forever; the browser only ever
 * upscales it by a whole number via CSS. Phaser's Scale.FIT would instead pick a
 * fractional zoom (e.g. 4.27x), which shimmers on every tilemap seam — the most
 * common reason indie pixel games look wrong.
 *
 * Deliberately free of Phaser imports so React can use it without pulling the
 * game engine into the main bundle.
 */

export const BASE_WIDTH = 320;
export const BASE_HEIGHT = 180;

/** Largest whole-number zoom that still fits the container; never below 1. */
export function computeIntegerZoom(containerWidth: number, containerHeight: number): number {
  if (!Number.isFinite(containerWidth) || !Number.isFinite(containerHeight)) return 1;
  const zoom = Math.floor(Math.min(containerWidth / BASE_WIDTH, containerHeight / BASE_HEIGHT));
  return Math.max(1, zoom);
}

export interface CanvasCssSize {
  readonly width: number;
  readonly height: number;
  readonly zoom: number;
}

export function canvasCssSize(containerWidth: number, containerHeight: number): CanvasCssSize {
  const zoom = computeIntegerZoom(containerWidth, containerHeight);
  return { width: BASE_WIDTH * zoom, height: BASE_HEIGHT * zoom, zoom };
}
