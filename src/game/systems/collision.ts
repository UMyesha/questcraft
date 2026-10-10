/**
 * Collision from the tilemap's `collision` OBJECT layer, not from tile flags.
 *
 * Object rectangles give one body per wall run instead of one per tile (a 40x30
 * map goes from ~1200 possible bodies to ~25), they are editable independently
 * of the artwork, and a doorway can be made walkable without repainting tiles.
 */

/** The parts of a Tiled object this needs; keeps the pure helper testable. */
export interface TiledRectLike {
  readonly name?: string;
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
}

export interface ColliderRect {
  readonly name: string;
  /** Top-left corner, in world pixels. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Centre, which is what Phaser positions bodies by. */
  readonly centerX: number;
  readonly centerY: number;
}

/** Rectangles only: points (spawns) and zero-area objects are skipped. */
export function toColliderRects(objects: readonly TiledRectLike[]): ColliderRect[] {
  const rects: ColliderRect[] = [];
  for (const object of objects) {
    const width = object.width ?? 0;
    const height = object.height ?? 0;
    if (width <= 0 || height <= 0) continue;
    const x = object.x ?? 0;
    const y = object.y ?? 0;
    rects.push({
      name: object.name ?? "solid",
      x,
      y,
      width,
      height,
      centerX: x + width / 2,
      centerY: y + height / 2,
    });
  }
  return rects;
}
