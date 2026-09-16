import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { findRawColorLiterals, scanForRawColorLiterals } from "./check-palette";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const kindsIn = (source: string) => findRawColorLiterals(source).map((finding) => finding.kind);

describe("findRawColorLiterals", () => {
  it.each([
    ["const c = '#fff';", "hex"],
    ["const c = '#12101c';", "hex"],
    ["const c = '#12101cff';", "hex"],
    ["background: #abcd;", "hex"],
    ["sprite.setTint(0x12101c);", "numeric-hex"],
    ["color: rgb(18 16 28);", "color-function"],
    ["color: rgba(0, 0, 0, 0.5);", "color-function"],
    ["color: hsl(250 20% 10%);", "color-function"],
    ["color: oklch(0.2 0.03 290);", "color-function"],
  ] as const)("flags %s", (source, kind) => {
    expect(kindsIn(source)).toEqual([kind]);
  });

  it.each([
    "const entity = '&#123;';",
    '<a href="#main">skip to content</a>',
    "const id = '#section-title';",
    "const mask = 0x1f;",
    "background: var(--qc-ui-panel);",
    "const n = 1234567;",
  ])("ignores %s", (source) => {
    expect(findRawColorLiterals(source)).toEqual([]);
  });

  it("reports 1-based line and column", () => {
    expect(findRawColorLiterals("a\n  b: #fff;")).toEqual([{ line: 2, column: 6, kind: "hex", text: "#fff" }]);
  });
});

describe("scanForRawColorLiterals", () => {
  let tempRoot: string | undefined;

  afterEach(() => {
    if (tempRoot) rmSync(tempRoot, { recursive: true, force: true });
    tempRoot = undefined;
  });

  function writeTree(files: Record<string, string>): string {
    const root = mkdtempSync(join(tmpdir(), "questcraft-palette-"));
    tempRoot = root;
    for (const [path, content] of Object.entries(files)) {
      const fullPath = join(root, path);
      mkdirSync(dirname(fullPath), { recursive: true });
      writeFileSync(fullPath, content);
    }
    return root;
  }

  it("fails on violations anywhere in src/ while exempting only the palette file", () => {
    const root = writeTree({
      "src/game/palette.ts": "export const gold = '#e8b33c';",
      "src/components/Badge.tsx": "export const style = { color: '#e8b33c' };",
      "src/app/globals.css": "body { color: rgb(0 0 0); }",
      "src/game/scenes/Hub.ts": "this.add.rectangle(0, 0, 16, 16, 0xe8b33c);",
      "scripts/tool.ts": "const outsideSrc = '#e8b33c';",
    });
    expect(scanForRawColorLiterals(root).map(({ file, kind }) => `${file} ${kind}`)).toEqual([
      "src/app/globals.css color-function",
      "src/components/Badge.tsx hex",
      "src/game/scenes/Hub.ts numeric-hex",
    ]);
  });

  it("finds no raw color literals in this repository", () => {
    expect(scanForRawColorLiterals(repoRoot)).toEqual([]);
  });
});
