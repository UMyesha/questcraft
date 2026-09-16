import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  cssVariableName,
  hexToPhaserColor,
  palette,
  paletteCssVariables,
  paletteTokens,
} from "./palette";

const HEX_COLOR = /^#[0-9a-f]{6}$/;

describe("palette", () => {
  it("defines every role the art-direction spec requires", () => {
    expect(Object.keys(palette.terrain).length).toBeGreaterThan(0);
    expect(Object.keys(palette.structure).length).toBeGreaterThan(0);
    expect(Object.keys(palette.ui)).toEqual(expect.arrayContaining(["panel", "border", "shadow"]));
    expect(Object.keys(palette.accent)).toEqual(expect.arrayContaining(["gold", "arcane"]));
    expect(Object.keys(palette.rarity)).toEqual(["common", "uncommon", "rare", "epic", "legendary"]);
    expect(Object.keys(palette.state)).toEqual(expect.arrayContaining(["success", "danger", "locked"]));
  });

  it("writes every value as lowercase #rrggbb", () => {
    for (const { token, hex } of paletteTokens()) {
      expect(hex, token).toMatch(HEX_COLOR);
    }
  });

  it("exposes one uniquely named CSS variable per color", () => {
    const variables = paletteCssVariables();
    expect(Object.keys(variables)).toHaveLength(paletteTokens().length);
    expect(variables[cssVariableName("ui-panel")]).toBe(palette.ui.panel);
    expect(variables["--qc-ui-text-inverse"]).toBe(palette.ui.textInverse);
  });

  it("converts colors to Phaser's integer format", () => {
    expect(hexToPhaserColor(palette.ui.panel)).toBe(Number.parseInt(palette.ui.panel.slice(1), 16));
    expect(() => hexToPhaserColor("gold")).toThrow();
  });

  it("is mapped completely into Tailwind's theme in globals.css", () => {
    const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
    for (const { token } of paletteTokens()) {
      expect(css, token).toContain(`--color-${token}: var(${cssVariableName(token)});`);
    }
  });
});
