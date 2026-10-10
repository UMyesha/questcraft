import { describe, expect, it } from "vitest";
import { BASE_HEIGHT, BASE_WIDTH, canvasCssSize, computeIntegerZoom } from "./resolution";

describe("computeIntegerZoom", () => {
  it("uses the base 16:9 resolution", () => {
    expect([BASE_WIDTH, BASE_HEIGHT]).toEqual([320, 180]);
    expect(BASE_WIDTH / BASE_HEIGHT).toBeCloseTo(16 / 9, 6);
  });

  it("hits exact integer multiples at the resolutions that matter", () => {
    expect(computeIntegerZoom(960, 540)).toBe(3);
    expect(computeIntegerZoom(1280, 720)).toBe(4);
    expect(computeIntegerZoom(1920, 1080)).toBe(6);
  });

  it("always returns a whole number, never a fractional zoom", () => {
    for (const [width, height] of [
      [1000, 600],
      [1365, 767],
      [1600, 900],
      [2559, 1439],
    ]) {
      const zoom = computeIntegerZoom(width!, height!);
      expect(Number.isInteger(zoom), `${width}x${height} -> ${zoom}`).toBe(true);
    }
  });

  it("is limited by the tighter axis", () => {
    expect(computeIntegerZoom(1920, 200)).toBe(1);
    expect(computeIntegerZoom(400, 1080)).toBe(1);
  });

  it("never drops below 1, even in a tiny or degenerate container", () => {
    expect(computeIntegerZoom(10, 10)).toBe(1);
    expect(computeIntegerZoom(0, 0)).toBe(1);
    expect(computeIntegerZoom(Number.NaN, 500)).toBe(1);
  });
});

describe("canvasCssSize", () => {
  it("scales both axes by the same whole number", () => {
    const { width, height, zoom } = canvasCssSize(1280, 720);
    expect(zoom).toBe(4);
    expect(width).toBe(BASE_WIDTH * 4);
    expect(height).toBe(BASE_HEIGHT * 4);
    // Equal scaling on both axes is what keeps pixels square.
    expect(width / BASE_WIDTH).toBe(height / BASE_HEIGHT);
  });
});
