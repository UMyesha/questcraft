import { describe, expect, it } from "vitest";
import { toColliderRects } from "./collision";

describe("toColliderRects", () => {
  it("converts Tiled rectangles to centred collider rects", () => {
    expect(toColliderRects([{ name: "Guild Hall", x: 96, y: 64, width: 64, height: 48 }])).toEqual([
      { name: "Guild Hall", x: 96, y: 64, width: 64, height: 48, centerX: 128, centerY: 88 },
    ]);
  });

  it("skips points and zero-area objects so spawns never become walls", () => {
    expect(
      toColliderRects([
        { name: "player_default", x: 328, y: 296, width: 0, height: 0 },
        { name: "degenerate", x: 10, y: 10, width: 16, height: 0 },
        { name: "negative", x: 10, y: 10, width: -16, height: 16 },
      ]),
    ).toEqual([]);
  });

  it("defaults missing fields rather than producing NaN geometry", () => {
    const [rect] = toColliderRects([{ width: 16, height: 16 }]);
    expect(rect).toEqual({ name: "solid", x: 0, y: 0, width: 16, height: 16, centerX: 8, centerY: 8 });
  });

  it("keeps every valid rectangle, in order", () => {
    const rects = toColliderRects([
      { name: "a", x: 0, y: 0, width: 16, height: 16 },
      { name: "skip", x: 0, y: 0, width: 0, height: 16 },
      { name: "b", x: 32, y: 0, width: 16, height: 16 },
    ]);
    expect(rects.map((rect) => rect.name)).toEqual(["a", "b"]);
  });
});
