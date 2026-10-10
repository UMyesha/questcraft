/**
 * Character animation definitions, driven by a data table rather than
 * imperative setup, so adding a second character sprite is a data change.
 *
 * Ninja Adventure convention, verified against the real files (see
 * docs/art-direction.md): `SeparateAnim/Walk.png` is 64x64 laid out as four
 * direction COLUMNS by four animation ROWS — not one direction per row. Column 1
 * shows the character's back in every row, which is what settles it. Phaser
 * numbers sheet frames row-major, so one direction's frames are strided by the
 * sheet width: [c, c+4, c+8, c+12].
 *
 * The pack has no multi-frame idle, so idle is the first walk frame of the
 * facing direction.
 */
import { DIRECTIONS, type Direction } from "./movement";

export const FRAME_SIZE = 16;
export const WALK_FRAME_COUNT = 4;
export const WALK_FRAME_RATE = 8;
/** Frames per row in the sheet — equal to the number of direction columns. */
export const SHEET_COLUMNS = 4;

/** Column index within Walk.png for each facing (0 = down, 1 = up, 2 = left, 3 = right). */
export const DIRECTION_COLUMN: Readonly<Record<Direction, number>> = {
  down: 0,
  up: 1,
  left: 2,
  right: 3,
};

export function walkAnimationKey(spriteKey: string, direction: Direction): string {
  return `${spriteKey}-walk-${direction}`;
}

/** Frame indices for one direction, top to bottom down its column. */
export function walkFrames(direction: Direction): number[] {
  const column = DIRECTION_COLUMN[direction];
  return Array.from({ length: WALK_FRAME_COUNT }, (_, index) => column + index * SHEET_COLUMNS);
}

/** The still frame used when a character stops. */
export function idleFrame(direction: Direction): number {
  return DIRECTION_COLUMN[direction];
}

/** Minimal structural view of Phaser's animation manager, so this stays testable. */
export interface AnimationRegistrar {
  exists(key: string): boolean;
  create(config: {
    key: string;
    frames: Array<{ key: string; frame: number }>;
    frameRate: number;
    repeat: number;
  }): unknown;
}

/** Registers the four walk loops for a sprite sheet. Idempotent. */
export function registerWalkAnimations(anims: AnimationRegistrar, spriteKey: string): string[] {
  const created: string[] = [];
  for (const direction of DIRECTIONS) {
    const key = walkAnimationKey(spriteKey, direction);
    if (anims.exists(key)) continue;
    anims.create({
      key,
      frames: walkFrames(direction).map((frame) => ({ key: spriteKey, frame })),
      frameRate: WALK_FRAME_RATE,
      repeat: -1,
    });
    created.push(key);
  }
  return created;
}
