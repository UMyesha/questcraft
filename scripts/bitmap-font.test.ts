import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  FIRST_CHAR_CODE,
  FONT_KEY,
  GLYPHS_PER_ROW,
  GLYPH_ROWS,
  GLYPH_SIZE,
  OUTPUT_DIR,
  buildFontXml,
  glyphs,
} from "./generate-bitmap-font";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

describe("bitmap font descriptor", () => {
  it("covers the whole sheet, one glyph per cell", () => {
    expect(glyphs()).toHaveLength(GLYPHS_PER_ROW * GLYPH_ROWS);
  });

  it("starts at SPACE and runs consecutively through ASCII", () => {
    const all = glyphs();
    expect(all[0]).toEqual({ id: 32, x: 0, y: 0 });
    expect(all[1]?.id).toBe(33);
    for (const [index, glyph] of all.entries()) {
      expect(glyph.id).toBe(FIRST_CHAR_CODE + index);
    }
  });

  it("includes the characters the HUD actually needs", () => {
    const ids = new Set(glyphs().map((glyph) => glyph.id));
    for (const character of "ELV0123456789[]XP ") {
      expect(ids.has(character.charCodeAt(0)), character).toBe(true);
    }
  });

  it("places every glyph on the 8px grid, inside the sheet", () => {
    for (const glyph of glyphs()) {
      expect(glyph.x % GLYPH_SIZE).toBe(0);
      expect(glyph.y % GLYPH_SIZE).toBe(0);
      expect(glyph.x).toBeLessThan(GLYPHS_PER_ROW * GLYPH_SIZE);
      expect(glyph.y).toBeLessThan(GLYPH_ROWS * GLYPH_SIZE);
    }
  });

  it("gives every glyph a unique cell", () => {
    const cells = new Set(glyphs().map((glyph) => `${glyph.x},${glyph.y}`));
    expect(cells.size).toBe(glyphs().length);
  });

  it("is deterministic", () => {
    expect(buildFontXml()).toBe(buildFontXml());
  });

  it("matches the committed descriptor (run `npm run assets:font` if this fails)", () => {
    const committed = readFileSync(join(repoRoot, OUTPUT_DIR, `${FONT_KEY}.xml`), "utf8");
    expect(committed.replace(/\r\n/g, "\n")).toBe(buildFontXml());
  });
});
