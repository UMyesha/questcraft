/**
 * Player movement maths — pure, so it is testable without Phaser, a canvas, or a
 * game loop. HubScene owns the sprite; this owns the decision.
 */

export const DIRECTIONS = ["down", "up", "left", "right"] as const;
export type Direction = (typeof DIRECTIONS)[number];

export interface DirectionalInput {
  readonly up: boolean;
  readonly down: boolean;
  readonly left: boolean;
  readonly right: boolean;
}

export interface Movement {
  readonly vx: number;
  readonly vy: number;
  /** The direction the sprite should face; null only when it has never moved. */
  readonly facing: Direction | null;
  readonly moving: boolean;
}

/** Pixels per second ≈ 4.4 tiles/s at 16px tiles. */
export const PLAYER_SPEED = 70;

/** Diagonals are normalised: without this, moving diagonally is 41% faster. */
const DIAGONAL_SCALE = Math.SQRT1_2;

const HORIZONTAL: ReadonlySet<Direction> = new Set<Direction>(["left", "right"]);

export function resolveMovement(
  input: DirectionalInput,
  speed: number = PLAYER_SPEED,
  previousFacing: Direction | null = null,
): Movement {
  // Opposite keys cancel, so left+right is a standstill rather than a jitter.
  const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);

  if (dx === 0 && dy === 0) {
    return { vx: 0, vy: 0, facing: previousFacing, moving: false };
  }

  const scale = dx !== 0 && dy !== 0 ? DIAGONAL_SCALE : 1;
  return {
    vx: dx * speed * scale,
    vy: dy * speed * scale,
    facing: resolveFacing(dx, dy, previousFacing),
    moving: true,
  };
}

/**
 * On a diagonal, keep facing the axis we were already facing. Without this
 * hysteresis the sprite flickers between (say) left and up while walking
 * diagonally.
 */
function resolveFacing(dx: number, dy: number, previousFacing: Direction | null): Direction {
  const horizontal: Direction = dx > 0 ? "right" : "left";
  const vertical: Direction = dy > 0 ? "down" : "up";

  if (dx !== 0 && dy !== 0) {
    if (previousFacing !== null && HORIZONTAL.has(previousFacing)) return horizontal;
    if (previousFacing !== null) return vertical;
    return horizontal;
  }
  return dx !== 0 ? horizontal : vertical;
}
