/**
 * PNG inspector for asset review and palette sampling.
 *
 * QuestCraft has no image library (and does not want one just for this), so this
 * decodes PNGs directly: bit depth 8 (plus indexed 1/2/4), color types 0/2/3/4/6,
 * filters 0-4, non-interlaced — which covers pixel-art PNGs.
 *
 * Used to verify the asset family's compatibility axes against the real files
 * (docs/art-direction.md §3) and to re-sample src/game/palette.ts from the pack.
 *
 *   tsx scripts/inspect-assets.ts <dir>                  aggregate: sizes per folder
 *   tsx scripts/inspect-assets.ts --colors 12 <file...>  per-file dimensions + top colors
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inflateSync } from "node:zlib";
import { encodePng } from "./generate-placeholders";

export interface DecodedPng {
  readonly width: number;
  readonly height: number;
  readonly colorType: number;
  readonly bitDepth: number;
  readonly interlaced: boolean;
  /** RGBA, 8 bits per channel, row-major. */
  readonly pixels: Uint8Array;
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

export function decodePng(buffer: Buffer): DecodedPng {
  if (buffer.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  let interlace = 0;
  let palette: Buffer | null = null;
  let paletteAlpha: Buffer | null = null;
  const idat: Buffer[] = [];

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8] ?? 8;
      colorType = data[9] ?? 6;
      interlace = data[12] ?? 0;
    } else if (type === "PLTE") palette = Buffer.from(data);
    else if (type === "tRNS") paletteAlpha = Buffer.from(data);
    else if (type === "IDAT") idat.push(Buffer.from(data));
    else if (type === "IEND") break;
    offset += 12 + length;
  }

  const channels = CHANNELS[colorType];
  if (channels === undefined) throw new Error(`unsupported color type ${colorType}`);
  if (interlace !== 0) throw new Error("interlaced PNGs are not supported");

  const raw = inflateSync(Buffer.concat(idat));
  const bitsPerPixel = channels * bitDepth;
  const bytesPerPixel = Math.max(1, Math.ceil(bitsPerPixel / 8));
  const stride = Math.ceil((width * bitsPerPixel) / 8);
  const lines = unfilter(raw, height, stride, bytesPerPixel);
  const pixels = toRgba({ lines, width, height, stride, bitDepth, colorType, palette, paletteAlpha });

  return { width, height, colorType, bitDepth, interlaced: false, pixels };
}

function unfilter(raw: Buffer, height: number, stride: number, bytesPerPixel: number): Buffer {
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)] ?? 0;
    const src = raw.subarray(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride);
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const rawByte = src[x] ?? 0;
      const a = x >= bytesPerPixel ? (cur[x - bytesPerPixel] ?? 0) : 0;
      const b = prev ? (prev[x] ?? 0) : 0;
      const c = prev && x >= bytesPerPixel ? (prev[x - bytesPerPixel] ?? 0) : 0;
      let value: number;
      switch (filter) {
        case 0: value = rawByte; break;
        case 1: value = rawByte + a; break;
        case 2: value = rawByte + b; break;
        case 3: value = rawByte + ((a + b) >> 1); break;
        case 4: value = rawByte + paeth(a, b, c); break;
        default: throw new Error(`unknown filter ${filter}`);
      }
      cur[x] = value & 255;
    }
  }
  return out;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

interface RgbaInput {
  lines: Buffer;
  width: number;
  height: number;
  stride: number;
  bitDepth: number;
  colorType: number;
  palette: Buffer | null;
  paletteAlpha: Buffer | null;
}

function toRgba({ lines, width, height, stride, bitDepth, colorType, palette, paletteAlpha }: RgbaInput): Uint8Array {
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const out = (y * width + x) * 4;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 255;
      if (colorType === 3) {
        const index = readIndex(lines, y * stride, x, bitDepth);
        r = palette?.[index * 3] ?? 0;
        g = palette?.[index * 3 + 1] ?? 0;
        b = palette?.[index * 3 + 2] ?? 0;
        a = paletteAlpha?.[index] ?? 255;
      } else {
        const step = bitDepth === 16 ? 2 : 1;
        const base = y * stride + x * (CHANNELS[colorType] ?? 4) * step;
        const at = (i: number) => lines[base + i * step] ?? 0;
        if (colorType === 0) { r = g = b = at(0); }
        else if (colorType === 4) { r = g = b = at(0); a = at(1); }
        else if (colorType === 2) { r = at(0); g = at(1); b = at(2); }
        else { r = at(0); g = at(1); b = at(2); a = at(3); }
      }
      pixels[out] = r;
      pixels[out + 1] = g;
      pixels[out + 2] = b;
      pixels[out + 3] = a;
    }
  }
  return pixels;
}

function readIndex(lines: Buffer, rowStart: number, x: number, bitDepth: number): number {
  if (bitDepth === 8) return lines[rowStart + x] ?? 0;
  const perByte = 8 / bitDepth;
  const byte = lines[rowStart + Math.floor(x / perByte)] ?? 0;
  const shift = 8 - bitDepth * ((x % perByte) + 1);
  return (byte >> shift) & ((1 << bitDepth) - 1);
}

export function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** Opaque colors by frequency, most common first. */
export function colorHistogram(png: DecodedPng): Array<{ hex: string; count: number }> {
  const counts = new Map<string, number>();
  for (let i = 0; i < png.pixels.length; i += 4) {
    if ((png.pixels[i + 3] ?? 0) < 128) continue;
    const hex = toHex(png.pixels[i] ?? 0, png.pixels[i + 1] ?? 0, png.pixels[i + 2] ?? 0);
    counts.set(hex, (counts.get(hex) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([hex, count]) => ({ hex, count }))
    .sort((left, right) => right.count - left.count || left.hex.localeCompare(right.hex));
}

function* walkPngs(directory: string): Generator<string> {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) yield* walkPngs(full);
    else if (extname(entry.name).toLowerCase() === ".png") yield full;
  }
}

function aggregate(root: string): void {
  const byFolder = new Map<string, Map<string, number>>();
  let total = 0;
  for (const file of walkPngs(root)) {
    total++;
    const rel = relative(root, file).split(sep);
    const folder = rel.length > 1 ? rel.slice(0, Math.min(2, rel.length - 1)).join("/") : ".";
    let dimensions: string;
    try {
      const png = decodePng(readFileSync(file));
      dimensions = `${png.width}x${png.height}`;
    } catch {
      dimensions = "unreadable";
    }
    const bucket = byFolder.get(folder) ?? new Map<string, number>();
    bucket.set(dimensions, (bucket.get(dimensions) ?? 0) + 1);
    byFolder.set(folder, bucket);
  }
  console.log(`PNG files: ${total}`);
  for (const folder of [...byFolder.keys()].sort()) {
    const sizes = [...(byFolder.get(folder) ?? new Map<string, number>()).entries()]
      .sort((left, right) => right[1] - left[1])
      .slice(0, 6)
      .map(([size, count]) => `${size}x${count}`)
      .join("  ");
    console.log(`${folder.padEnd(44)} ${sizes}`);
  }
}

function inspectFiles(files: readonly string[], colorCount: number): void {
  for (const file of files) {
    try {
      const png = decodePng(readFileSync(file));
      const grid = png.width % 16 === 0 && png.height % 16 === 0 ? "16-grid" : "off-grid";
      const histogram = colorHistogram(png);
      console.log(
        `${file}\n  ${png.width}x${png.height}  colorType=${png.colorType} bitDepth=${png.bitDepth}  ${grid}  distinctColors=${histogram.length}`,
      );
      if (colorCount > 0) {
        console.log(`  top: ${histogram.slice(0, colorCount).map(({ hex, count }) => `${hex}(${count})`).join(" ")}`);
      }
    } catch (error) {
      console.log(`${file}\n  ERROR ${(error as Error).message}`);
    }
  }
}

/** Crop a region and magnify it by an integer factor, so tile cells can be counted by eye. */
export function cropScaled(
  png: DecodedPng,
  x: number,
  y: number,
  width: number,
  height: number,
  scale: number,
): { width: number; height: number; pixels: Uint8Array } {
  const out = new Uint8Array(width * scale * height * scale * 4);
  const outWidth = width * scale;
  for (let row = 0; row < height * scale; row++) {
    for (let column = 0; column < outWidth; column++) {
      const sourceX = x + Math.floor(column / scale);
      const sourceY = y + Math.floor(row / scale);
      const source = (sourceY * png.width + sourceX) * 4;
      const target = (row * outWidth + column) * 4;
      for (let channel = 0; channel < 4; channel++) {
        out[target + channel] = png.pixels[source + channel] ?? 0;
      }
    }
  }
  return { width: outWidth, height: height * scale, pixels: out };
}

export interface TileSummary {
  readonly tileX: number;
  readonly tileY: number;
  /** Most common opaque color, or null when the tile is fully transparent. */
  readonly dominant: string | null;
  /** 0-1 share of pixels that are opaque. */
  readonly opacity: number;
  readonly distinctColors: number;
}

export function summarizeTile(png: DecodedPng, tileX: number, tileY: number, tileSize: number): TileSummary {
  const counts = new Map<string, number>();
  let opaque = 0;
  for (let y = 0; y < tileSize; y++) {
    for (let x = 0; x < tileSize; x++) {
      const px = tileX * tileSize + x;
      const py = tileY * tileSize + y;
      if (px >= png.width || py >= png.height) continue;
      const i = (py * png.width + px) * 4;
      if ((png.pixels[i + 3] ?? 0) < 128) continue;
      opaque++;
      const hex = toHex(png.pixels[i] ?? 0, png.pixels[i + 1] ?? 0, png.pixels[i + 2] ?? 0);
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
    }
  }
  let dominant: string | null = null;
  let best = 0;
  for (const [hex, count] of counts) {
    if (count > best || (count === best && dominant !== null && hex < dominant)) {
      dominant = hex;
      best = count;
    }
  }
  return {
    tileX,
    tileY,
    dominant,
    opacity: opaque / (tileSize * tileSize),
    distinctColors: counts.size,
  };
}

interface TileMapOptions {
  tileX: number;
  tileY: number;
  tilesWide: number;
  tilesHigh: number;
  tileSize: number;
}

/**
 * Prints a letter grid of each tile's dominant color. Reading tile indices off a
 * magnified screenshot is guesswork; this is exact.
 */
function printTileMap(png: DecodedPng, options: TileMapOptions): void {
  const { tileX, tileY, tilesWide, tilesHigh, tileSize } = options;
  const columns = Math.floor(png.width / tileSize);
  const letters = new Map<string, string>();
  const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const rows: string[] = [];

  for (let row = tileY; row < tileY + tilesHigh; row++) {
    const cells: string[] = [];
    for (let column = tileX; column < tileX + tilesWide; column++) {
      const tile = summarizeTile(png, column, row, tileSize);
      if (tile.dominant === null) {
        cells.push(" . ");
        continue;
      }
      let letter = letters.get(tile.dominant);
      if (letter === undefined) {
        letter = alphabet[letters.size] ?? "?";
        letters.set(tile.dominant, letter);
      }
      // Uppercase marks a tile with transparent pixels (an edge or prop, not a fill).
      cells.push(` ${tile.opacity > 0.99 ? letter : letter.toUpperCase()} `);
    }
    rows.push(`${String(row).padStart(3)} |${cells.join("")}| index ${row * columns + tileX}..${row * columns + tileX + tilesWide - 1}`);
  }

  console.log(`tileset ${png.width}x${png.height} = ${columns} columns x ${Math.floor(png.height / tileSize)} rows (tile ${tileSize})`);
  console.log(`    ${Array.from({ length: tilesWide }, (_, i) => String(tileX + i).padStart(2).padEnd(3)).join("")}`);
  for (const row of rows) console.log(row);
  console.log("legend (lowercase = fully opaque fill, uppercase = has transparency):");
  for (const [hex, letter] of letters) console.log(`  ${letter} ${hex}`);
}

function takeNumberFlag(args: string[], flag: string, fallback: number): number {
  const index = args.indexOf(flag);
  if (index === -1) return fallback;
  const value = Number(args[index + 1] ?? fallback);
  args.splice(index, 2);
  return value;
}

function takeStringFlag(args: string[], flag: string): string | null {
  const index = args.indexOf(flag);
  if (index === -1) return null;
  const value = args[index + 1] ?? null;
  args.splice(index, 2);
  return value;
}

function main(argv: readonly string[]): void {
  const args = [...argv];
  let colorCount = 0;
  const colorsFlag = args.indexOf("--colors");
  if (colorsFlag !== -1) {
    colorCount = Number(args[colorsFlag + 1] ?? 10);
    args.splice(colorsFlag, 2);
  }

  const mapSpec = takeStringFlag(args, "--map");
  if (mapSpec) {
    const tileSize = takeNumberFlag(args, "--tile", 16);
    const [tileX = 0, tileY = 0, tilesWide = 8, tilesHigh = 8] = mapSpec.split(",").map(Number);
    const source = args[0];
    if (!source) throw new Error("--map needs a source file");
    printTileMap(decodePng(readFileSync(source)), { tileX, tileY, tilesWide, tilesHigh, tileSize });
    return;
  }

  const cropSpec = takeStringFlag(args, "--crop");
  if (cropSpec) {
    const scale = takeNumberFlag(args, "--scale", 4);
    const outPath = takeStringFlag(args, "--out") ?? "crop.png";
    const [x = 0, y = 0, w = 16, h = 16] = cropSpec.split(",").map(Number);
    const source = args[0];
    if (!source) throw new Error("--crop needs a source file");
    const png = decodePng(readFileSync(source));
    const cropped = cropScaled(png, x, y, w, h, scale);
    writeFileSync(outPath, encodePng({ file: outPath, ...cropped }));
    console.log(
      `wrote ${outPath} — source ${png.width}x${png.height}, crop ${x},${y} ${w}x${h} (tiles ${x / 16},${y / 16} ${w / 16}x${h / 16}) at ${scale}x`,
    );
    return;
  }
  if (args.length === 0) {
    console.error("usage: inspect-assets.ts [--colors N] <dir|file...>");
    process.exitCode = 1;
    return;
  }
  if (args.length === 1 && args[0] && statSync(args[0]).isDirectory()) {
    aggregate(args[0]);
    return;
  }
  inspectFiles(args, colorCount || 10);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}

export { fileURLToPath };
