/**
 * Generates a BMFont XML descriptor for the pack's 8x8 pixel font.
 *
 * In-canvas text must be a bitmap font: Phaser's Text object rasterises a TTF
 * with antialiasing, which looks wrong beside 16px tiles. The pack ships
 * `Ui/Font/font8x8.png` as a bare image with no descriptor, so this derives one.
 *
 * The sheet is ASCII in reading order starting at SPACE (32), 15 glyphs per row,
 * 8 rows — verified by inspecting the actual image.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const GLYPH_SIZE = 8;
export const GLYPHS_PER_ROW = 15;
export const GLYPH_ROWS = 8;
export const FIRST_CHAR_CODE = 32; // space
export const FONT_KEY = "font8x8";
export const OUTPUT_DIR = "public/game/fonts";

export interface Glyph {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

export function glyphs(): Glyph[] {
  const total = GLYPHS_PER_ROW * GLYPH_ROWS;
  return Array.from({ length: total }, (_, index) => ({
    id: FIRST_CHAR_CODE + index,
    x: (index % GLYPHS_PER_ROW) * GLYPH_SIZE,
    y: Math.floor(index / GLYPHS_PER_ROW) * GLYPH_SIZE,
  }));
}

export function buildFontXml(): string {
  const all = glyphs();
  const lines = all.map(
    (glyph) =>
      `    <char id="${glyph.id}" x="${glyph.x}" y="${glyph.y}" width="${GLYPH_SIZE}" height="${GLYPH_SIZE}"` +
      ` xoffset="0" yoffset="0" xadvance="${GLYPH_SIZE}" page="0" chnl="15"/>`,
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<font>",
    `  <info face="${FONT_KEY}" size="${GLYPH_SIZE}"/>`,
    `  <common lineHeight="${GLYPH_SIZE}" base="${GLYPH_SIZE}" scaleW="${GLYPHS_PER_ROW * GLYPH_SIZE}" scaleH="${GLYPH_ROWS * GLYPH_SIZE}" pages="1"/>`,
    "  <pages>",
    `    <page id="0" file="${FONT_KEY}.png"/>`,
    "  </pages>",
    `  <chars count="${all.length}">`,
    ...lines,
    "  </chars>",
    "</font>",
    "",
  ].join("\n");
}

function main(): void {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const outputDir = join(root, OUTPUT_DIR);
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(join(outputDir, `${FONT_KEY}.xml`), buildFontXml());
  console.log(`wrote ${OUTPUT_DIR}/${FONT_KEY}.xml (${glyphs().length} glyphs)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
