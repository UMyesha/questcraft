import { describe, expect, it } from "vitest";
import { PLAYER_SPEED, resolveMovement, type DirectionalInput } from "./movement";

const NONE: DirectionalInput = { up: false, down: false, left: false, right: false };
const input = (partial: Partial<DirectionalInput>): DirectionalInput => ({ ...NONE, ...partial });
const speedOf = (vx: number, vy: number) => Math.hypot(vx, vy);

describe("resolveMovement", () => {
  it("stands still with no input", () => {
    expect(resolveMovement(NONE)).toEqual({ vx: 0, vy: 0, facing: null, moving: false });
  });

  it("keeps the previous facing when input stops", () => {
    const result = resolveMovement(NONE, PLAYER_SPEED, "left");
    expect(result).toEqual({ vx: 0, vy: 0, facing: "left", moving: false });
  });

  it.each([
    ["right", { right: true }, PLAYER_SPEED, 0],
    ["left", { left: true }, -PLAYER_SPEED, 0],
    ["down", { down: true }, 0, PLAYER_SPEED],
    ["up", { up: true }, 0, -PLAYER_SPEED],
  ] as const)("moves %s at full speed", (facing, keys, vx, vy) => {
    expect(resolveMovement(input(keys))).toEqual({ vx, vy, facing, moving: true });
  });

  it.each([
    ["left+right", { left: true, right: true }],
    ["up+down", { up: true, down: true }],
    ["all four", { up: true, down: true, left: true, right: true }],
  ] as const)("cancels opposing input: %s", (_label, keys) => {
    const result = resolveMovement(input(keys));
    expect([result.vx, result.vy, result.moving]).toEqual([0, 0, false]);
  });

  it("normalises diagonals so they are not faster than cardinals", () => {
    const diagonal = resolveMovement(input({ down: true, right: true }));
    expect(speedOf(diagonal.vx, diagonal.vy)).toBeCloseTo(PLAYER_SPEED, 6);
    expect(diagonal.vx).toBeCloseTo(diagonal.vy, 6);
    expect(diagonal.vx).toBeLessThan(PLAYER_SPEED);
  });

  it("holds every diagonal to the same speed as a cardinal", () => {
    for (const keys of [
      { up: true, left: true },
      { up: true, right: true },
      { down: true, left: true },
      { down: true, right: true },
    ]) {
      const result = resolveMovement(input(keys));
      expect(speedOf(result.vx, result.vy)).toBeCloseTo(PLAYER_SPEED, 6);
    }
  });

  it("keeps the horizontal facing when turning diagonally from a horizontal walk", () => {
    expect(resolveMovement(input({ down: true, right: true }), PLAYER_SPEED, "left").facing).toBe("right");
  });

  it("keeps the vertical facing when turning diagonally from a vertical walk", () => {
    expect(resolveMovement(input({ down: true, right: true }), PLAYER_SPEED, "up").facing).toBe("down");
  });

  it("prefers horizontal on a diagonal with no previous facing", () => {
    expect(resolveMovement(input({ up: true, left: true })).facing).toBe("left");
  });

  it("covers all 16 input combinations without throwing", () => {
    const results = [];
    for (let mask = 0; mask < 16; mask++) {
      const keys: DirectionalInput = {
        up: Boolean(mask & 1),
        down: Boolean(mask & 2),
        left: Boolean(mask & 4),
        right: Boolean(mask & 8),
      };
      const result = resolveMovement(keys);
      // Speed is either zero or exactly PLAYER_SPEED — never a faster diagonal.
      const magnitude = speedOf(result.vx, result.vy);
      expect(magnitude === 0 || Math.abs(magnitude - PLAYER_SPEED) < 1e-6, JSON.stringify(keys)).toBe(true);
      expect(result.moving).toBe(magnitude > 0);
      results.push(result);
    }
    expect(results).toHaveLength(16);
  });

  it("scales with the speed argument", () => {
    expect(resolveMovement(input({ right: true }), 10).vx).toBe(10);
  });
});
