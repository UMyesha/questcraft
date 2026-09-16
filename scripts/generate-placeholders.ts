/**
 * Generates QuestCraft's CI/E2E placeholder images into public/game/placeholder/.
 *
 * These are flat-color test shapes, not game art. They exist so every public
 * pipeline (CI, E2E, previews) runs without touching restricted third-party
 * assets (docs/art-direction.md §Licensing). Every pixel uses a palette color.
 *
 * Run `npm run assets:placeholders` after changing this file or the palette;
 * scripts/placeholders.test.ts fails if the committed PNGs drift from it.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deflateSync } from "node:zlib";
import { palette } from "../src/game/palette";

export const TILE = 16;
export const PLACEHOLDER_DIR = "public/game/placeholder";
export const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export interface PixelImage {
  readonly file: string;
  readonly width: number;
  readonly height: number;
  /** RGBA, 8 bits per channel, row-major. */
  readonly pixels: Uint8Array;
}

class PixelCanvas {
  readonly pixels: Uint8Array;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.pixels = new Uint8Array(width * height * 4);
  }

  rect(x: number, y: number, w: number, h: number, hex: string): this {
    const value = Number.parseInt(hex.slice(1), 16);
    for (let py = y; py < y + h; py++) {
      for (let px = x; px < x + w; px++) {
        const i = (py * this.width + px) * 4;
        this.pixels[i] = (value >> 16) & 255;
        this.pixels[i + 1] = (value >> 8) & 255;
        this.pixels[i + 2] = value & 255;
        this.pixels[i + 3] = 255;
      }
    }
    return this;
  }

  /** A filled rectangle with a 1px outline. */
  outlined(x: number, y: number, w: number, h: number, fill: string, outline: string): this {
    return this.rect(x, y, w, h, outline).rect(x + 1, y + 1, w - 2, h - 2, fill);
  }

  toImage(file: string): PixelImage {
    return { file, width: this.width, height: this.height, pixels: this.pixels };
  }
}

const TERRAIN_TILES = [
  palette.terrain.grass,
  palette.terrain.dirt,
  palette.terrain.cobble,
  palette.terrain.water,
  palette.structure.wood,
  palette.structure.stone,
  palette.structure.roof,
  palette.structure.thatch,
];

/** One row of 16×16 tiles. Edge lines keep tile boundaries visible; the 2px dot exposes any smoothing. */
function terrainSheet(): PixelImage {
  const canvas = new PixelCanvas(TERRAIN_TILES.length * TILE, TILE);
  TERRAIN_TILES.forEach((color, index) => {
    const x = index * TILE;
    canvas
      .rect(x, 0, TILE, TILE, color)
      .rect(x, TILE - 1, TILE, 1, palette.ui.shadow)
      .rect(x + TILE - 1, 0, 1, TILE, palette.ui.shadow)
      .rect(x + 3, 3, 2, 2, palette.ui.panel);
  });
  return canvas.toImage("terrain.png");
}

/** A 16×16 stand-in for the player sprite — the Ninja Adventure character size (PLAN.md D-001). */
function heroSprite(): PixelImage {
  const canvas = new PixelCanvas(TILE, TILE);
  canvas
    .outlined(4, 2, 8, 7, palette.ui.panel, palette.ui.border)
    .outlined(3, 9, 10, 6, palette.accent.arcane, palette.ui.border);
  return canvas.toImage("hero.png");
}

/** A 24×24 nine-slice panel frame with 8px corners. */
function panelNineSlice(): PixelImage {
  const size = 24;
  const canvas = new PixelCanvas(size, size);
  canvas
    .rect(0, 0, size, size, palette.ui.border)
    .rect(2, 2, size - 4, size - 4, palette.ui.panel)
    .rect(2, size - 3, size - 4, 1, palette.ui.panelShade)
    .rect(size - 3, 2, 1, size - 4, palette.ui.panelShade);
  return canvas.toImage("panel-9slice.png");
}

export function renderPlaceholders(): PixelImage[] {
  return [terrainSheet(), heroSprite(), panelNineSlice()];
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** Minimal RGBA PNG encoder: one IDAT, filter type 0 on every row. */
export function encodePng({ width, height, pixels }: PixelImage): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // color type: RGBA
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(raw, { level: 9 })),
    pngChunk("IEND", new Uint8Array(0)),
  ]);
}

function main(): void {
  const outputDir = join(fileURLToPath(new URL("..", import.meta.url)), PLACEHOLDER_DIR);
  mkdirSync(outputDir, { recursive: true });
  for (const image of renderPlaceholders()) {
    writeFileSync(join(outputDir, image.file), encodePng(image));
    console.log(`wrote ${PLACEHOLDER_DIR}/${image.file} (${image.width}x${image.height})`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
