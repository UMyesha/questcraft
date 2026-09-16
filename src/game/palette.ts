/**
 * The QuestCraft palette — the ONLY file in src/ where a color value may be written.
 *
 * `npm run lint` scans src/ for raw color literals (hex strings, 0x numbers,
 * rgb()/hsl()/oklch()…) and fails on any outside this file. React reaches these
 * colors through CSS custom properties (paletteCssVariables → RootLayout →
 * src/app/globals.css); Phaser will reach them through hexToPhaserColor.
 *
 * PROVISIONAL VALUES. The role map below is the contract from
 * docs/art-direction.md. The hex values are a placeholder cozy-fantasy set until
 * the asset family is acquired, at which point they are re-sampled from its
 * tiles and UI so the web UI and the game world share a single palette.
 */
export const palette = {
  terrain: {
    grassLight: "#8fc26a",
    grass: "#5e9e4a",
    grassDark: "#3d6e3a",
    dirt: "#b3875a",
    sand: "#dcc38e",
    cobble: "#9a9087",
    water: "#4f8fba",
    waterDeep: "#2f5f8a",
  },
  structure: {
    wood: "#8a5a3b",
    woodDark: "#5c3a2a",
    stone: "#7d7a80",
    stoneDark: "#4e4b55",
    roof: "#b0504a",
    thatch: "#c9a45c",
  },
  ui: {
    ground: "#1b1726",
    panel: "#f1e3c3",
    panelShade: "#d8c29a",
    border: "#3b2a2f",
    shadow: "#120e18",
    text: "#2a1e22",
    textMuted: "#7b6a5f",
    textInverse: "#f6eedd",
  },
  accent: {
    gold: "#e8b33c",
    goldDark: "#a8741f",
    arcane: "#8a6fd6",
    arcaneLight: "#b9a6f0",
  },
  rarity: {
    common: "#b8b0a2",
    uncommon: "#6fbf5a",
    rare: "#4f8fd6",
    epic: "#a45ad6",
    legendary: "#e89a3c",
  },
  state: {
    success: "#5fae4e",
    danger: "#c84a3f",
    locked: "#6b6475",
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
