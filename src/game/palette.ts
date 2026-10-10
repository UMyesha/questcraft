/**
 * The QuestCraft palette — the ONLY file in src/ where a color value may be written.
 *
 * `npm run lint` scans src/ for raw color literals (hex strings, 0x numbers,
 * rgb()/hsl()/oklch()…) and fails on any outside this file. React reaches these
 * colors through CSS custom properties (paletteCssVariables → RootLayout →
 * src/app/globals.css); Phaser reaches them through hexToPhaserColor.
 *
 * SOURCE OF TRUTH: every value below is sampled from the Ninja Adventure Asset
 * Pack (CC0, Pixel-Boy and AAA) — specifically its own `Palette.png` swatch,
 * mirrored here as PACK_SWATCH and enforced by palette.test.ts. That keeps the
 * web UI and the rendered game world on one set of colors, so a React panel can
 * never drift from the tiles beside it.
 *
 * Swatch extracted with: tsx scripts/inspect-assets.ts --colors 60 "<pack>/Palette.png"
 */

/**
 * The pack's complete 53-color swatch, from `Palette.png` (10×9, 53 distinct
 * colors), sorted. Colors are facts about the artwork, not artwork themselves;
 * the pack is CC0 regardless. Every role value must be one of these.
 */
export const PACK_SWATCH: readonly string[] = [
  "#141b1b", "#2d697b", "#345a52", "#3b3643", "#4a5270", "#4e484a", "#543c52",
  "#548789", "#56864c", "#5f7160", "#695953", "#71ddee", "#74a334", "#79b8ce",
  "#816855", "#8d977f", "#8e7c73", "#8f3e56", "#8feff1", "#90775e", "#965340",
  "#9c6546", "#a3754e", "#a5608b", "#a8a129", "#abc2bc", "#adbc3a", "#b3957f",
  "#b8dce5", "#bd7959", "#c8966b", "#cf736d", "#d14b34", "#d2b37d", "#d3865f",
  "#d3a2c0", "#d78b4a", "#e0394c", "#e46d3a", "#eecf9b", "#ef914f", "#ef9597",
  "#f1c471", "#f2ad7d", "#f2eaf1", "#fce2ca", "#ff9554", "#ffad5d", "#ffbc75",
  "#ffcb8d", "#ffcba9", "#ffe18d", "#ffffff",
];

/** The pack's universal outline color, used on characters, props, and tiles alike. */
export const OUTLINE = "#141b1b";

export const palette = {
  terrain: {
    grassLight: "#adbc3a",
    grass: "#74a334",
    grassDark: "#56864c",
    dirt: "#90775e",
    sand: "#eecf9b",
    cobble: "#8d977f",
    water: "#79b8ce",
    waterDeep: "#2d697b",
  },
  structure: {
    wood: "#a3754e",
    woodDark: "#695953",
    stone: "#abc2bc",
    stoneDark: "#5f7160",
    roof: "#e46d3a",
    thatch: "#d2b37d",
  },
  ui: {
    ground: "#141b1b",
    panel: "#f2eaf1",
    panelShade: "#fce2ca",
    border: "#965340",
    shadow: "#3b3643",
    text: "#141b1b",
    textMuted: "#8e7c73",
    textInverse: "#f2eaf1",
  },
  accent: {
    gold: "#ffe18d",
    goldDark: "#d78b4a",
    arcane: "#a5608b",
    arcaneLight: "#d3a2c0",
  },
  rarity: {
    common: "#8d977f",
    uncommon: "#56864c",
    rare: "#79b8ce",
    epic: "#a5608b",
    legendary: "#f1c471",
  },
  state: {
    success: "#56864c",
    danger: "#e0394c",
    locked: "#4e484a",
  },
} as const;

export type Palette = typeof palette;

export interface PaletteToken {
  /** `group-kebab-name`, e.g. `ui-text-inverse`. */
  readonly token: string;
  readonly hex: string;
}

/** Every palette color, in declaration order. */
export function paletteTokens(): PaletteToken[] {
  const tokens: PaletteToken[] = [];
  for (const [group, colors] of Object.entries(palette)) {
    for (const [name, hex] of Object.entries(colors)) {
      tokens.push({ token: `${group}-${toKebabCase(name)}`, hex });
    }
  }
  return tokens;
}

export function cssVariableName(token: string): string {
  return `--qc-${token}`;
}

/** The palette as CSS custom properties, applied to <html> by RootLayout. */
export function paletteCssVariables(): Record<string, string> {
  return Object.fromEntries(paletteTokens().map(({ token, hex }) => [cssVariableName(token), hex]));
}

/** Phaser takes colors as integers (e.g. for tints and fills). */
export function hexToPhaserColor(hex: string): number {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) {
    throw new Error(`Expected a #rrggbb color, received "${hex}"`);
  }
  return Number.parseInt(hex.slice(1), 16);
}

function toKebabCase(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}
