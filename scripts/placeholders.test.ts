import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { paletteTokens } from "../src/game/palette";
import { PLACEHOLDER_DIR, PNG_SIGNATURE, TILE, encodePng, renderPlaceholders, type PixelImage } from "./generate-placeholders";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

/** Decodes the PNGs this project writes (RGBA, 8-bit, filter 0). Compares pixels, not compressed bytes. */
function decodePng(buffer: Buffer): Omit<PixelImage, "file"> {
  expect(buffer.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
  let offset = 8;
  let width = 0;
  let height = 0;
  const idat: Buffer[] = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      expect([data[8], data[9]]).toEqual([8, 6]);
    }
    if (type === "IDAT") idat.push(data);
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    expect(raw[rowStart]).toBe(0);
    pixels.set(raw.subarray(rowStart + 1, rowStart + 1 + stride), y * stride);
  }
  return { width, height, pixels };
}

const images = renderPlaceholders();

describe("placeholder images", () => {
  it.each(images.map((image) => [image.file, image] as const))(
    "committed %s matches the generator pixel-for-pixel (run `npm run assets:placeholders` if not)",
    (file, image) => {
      const committed = decodePng(readFileSync(join(repoRoot, PLACEHOLDER_DIR, file)));
      expect(committed.width).toBe(image.width);
      expect(committed.height).toBe(image.height);
      expect(Buffer.from(committed.pixels).equals(Buffer.from(image.pixels))).toBe(true);
    },
  );

  it("encodes PNGs that decode back to the same pixels", () => {
    for (const image of images) {
      const decoded = decodePng(encodePng(image));
      expect(Buffer.from(decoded.pixels).equals(Buffer.from(image.pixels))).toBe(true);
    }
  });

  it("aligns tiles and the character to the 16px grid", () => {
    const byFile = new Map(images.map((image) => [image.file, image]));
    const terrain = byFile.get("terrain.png");
    const hero = byFile.get("hero.png");
    expect(terrain && terrain.width % TILE === 0 && terrain.height === TILE).toBe(true);
    // 16×16 characters: the Ninja Adventure family's size (PLAN.md D-001).
    expect([hero?.width, hero?.height]).toEqual([TILE, TILE]);
  });

  it("uses only palette colors for every opaque pixel", () => {
    const allowed = new Set(paletteTokens().map(({ hex }) => hex.slice(1)));
    for (const { file, pixels } of images) {
      for (let i = 0; i < pixels.length; i += 4) {
        const alpha = pixels[i + 3];
        if (alpha === 0) continue;
        expect(alpha, file).toBe(255);
        const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]]
          .map((channel) => (channel ?? 0).toString(16).padStart(2, "0"))
          .join("");
        expect(allowed.has(rgb), `${file} pixel ${i / 4}`).toBe(true);
      }
    }
  });
});
