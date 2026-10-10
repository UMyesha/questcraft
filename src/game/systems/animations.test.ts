import { describe, expect, it, vi } from "vitest";
import {
  DIRECTION_COLUMN,
  WALK_FRAME_COUNT,
  idleFrame,
  registerWalkAnimations,
  walkAnimationKey,
  walkFrames,
  type AnimationRegistrar,
} from "./animations";
import { DIRECTIONS } from "./movement";

function fakeRegistrar(existing: string[] = []): AnimationRegistrar & { create: ReturnType<typeof vi.fn> } {
  const keys = new Set(existing);
  return {
    exists: (key: string) => keys.has(key),
    create: vi.fn((config: { key: string }) => keys.add(config.key)),
  };
}

describe("walk animation frames", () => {
  it("maps each direction to its own COLUMN of the 4x4 sheet", () => {
    // The sheet is direction-per-column; Phaser numbers frames row-major, so a
    // direction's frames are strided by the sheet width.
    expect(new Set(Object.values(DIRECTION_COLUMN)).size).toBe(DIRECTIONS.length);
    expect(walkFrames("down")).toEqual([0, 4, 8, 12]);
    expect(walkFrames("up")).toEqual([1, 5, 9, 13]);
    expect(walkFrames("left")).toEqual([2, 6, 10, 14]);
    expect(walkFrames("right")).toEqual([3, 7, 11, 15]);
  });

  it("covers all 16 frames exactly once across the four directions", () => {
    const all = DIRECTIONS.flatMap((direction) => walkFrames(direction));
    expect(all).toHaveLength(DIRECTIONS.length * WALK_FRAME_COUNT);
    expect(new Set(all).size).toBe(all.length);
    expect([...all].sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, i) => i));
  });

  it("uses the first frame of a direction as its idle pose", () => {
    for (const direction of DIRECTIONS) {
      expect(idleFrame(direction)).toBe(walkFrames(direction)[0]);
    }
  });

  it("namespaces animation keys per sprite sheet", () => {
    expect(walkAnimationKey("player", "down")).toBe("player-walk-down");
    expect(walkAnimationKey("villager", "down")).not.toBe(walkAnimationKey("player", "down"));
  });
});

describe("registerWalkAnimations", () => {
  it("creates one looping animation per direction", () => {
    const anims = fakeRegistrar();
    const created = registerWalkAnimations(anims, "player");

    expect(created).toHaveLength(DIRECTIONS.length);
    expect(anims.create).toHaveBeenCalledTimes(DIRECTIONS.length);
    const config = anims.create.mock.calls[0]?.[0] as { frames: unknown[]; repeat: number; frameRate: number };
    expect(config.frames).toHaveLength(WALK_FRAME_COUNT);
    expect(config.repeat).toBe(-1);
    expect(config.frameRate).toBeGreaterThan(0);
  });

  it("is idempotent, so a scene restart does not re-register", () => {
    const anims = fakeRegistrar();
    registerWalkAnimations(anims, "player");
    const second = registerWalkAnimations(anims, "player");

    expect(second).toEqual([]);
    expect(anims.create).toHaveBeenCalledTimes(DIRECTIONS.length);
  });
});
