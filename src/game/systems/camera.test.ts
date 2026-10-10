import { describe, expect, it } from "vitest";
import { clampScroll, computeCameraScroll, snapScroll, type CameraInput } from "./camera";

const BASE: CameraInput = {
  targetX: 320,
  targetY: 240,
  viewportWidth: 320,
  viewportHeight: 180,
  worldWidth: 640,
  worldHeight: 480,
};

describe("computeCameraScroll", () => {
  it("centres the target inside the world", () => {
    expect(computeCameraScroll(BASE)).toEqual({ scrollX: 160, scrollY: 150 });
  });

  it("never scrolls past the world edges", () => {
    expect(computeCameraScroll({ ...BASE, targetX: 0, targetY: 0 })).toEqual({ scrollX: 0, scrollY: 0 });
    expect(computeCameraScroll({ ...BASE, targetX: 10_000, targetY: 10_000 })).toEqual({
      scrollX: 640 - 320,
      scrollY: 480 - 180,
    });
  });

  it("always returns whole pixels, even from fractional positions", () => {
    // This is the rule that stops tilemap seams from shimmering.
    for (const targetX of [100.5, 100.25, 100.75, 333.333]) {
      const { scrollX } = computeCameraScroll({ ...BASE, targetX });
      expect(Number.isInteger(scrollX), `scrollX ${scrollX}`).toBe(true);
    }
  });

  it("centres a world smaller than the viewport instead of scrolling it", () => {
    const scroll = computeCameraScroll({ ...BASE, worldWidth: 160, worldHeight: 100 });
    expect(scroll).toEqual({ scrollX: Math.round((160 - 320) / 2), scrollY: Math.round((100 - 180) / 2) });
  });
});

describe("clampScroll", () => {
  it("keeps values within [0, world - viewport]", () => {
    expect(clampScroll(-50, 320, 640)).toBe(0);
    expect(clampScroll(500, 320, 640)).toBe(320);
    expect(clampScroll(100, 320, 640)).toBe(100);
  });
});

describe("snapScroll", () => {
  it("rounds both axes", () => {
    expect(snapScroll({ scrollX: 10.4, scrollY: -3.6 })).toEqual({ scrollX: 10, scrollY: -4 });
  });
});
