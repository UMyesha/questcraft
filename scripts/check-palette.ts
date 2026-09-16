/**
 * Palette enforcement (docs/art-direction.md): no raw color literals anywhere in
 * src/ except src/game/palette.ts. Runs as part of `npm run lint`.
 *
 * Flags hex strings (#rgb, #rgba, #rrggbb, #rrggbbaa), 6/8-digit numeric hex
 * (Phaser's 0xrrggbb), and CSS color functions (rgb, hsl, hwb, lab, lch, oklab,
 * oklch). Deliberately strict: there is no inline escape hatch. Named CSS colors
 * (e.g. `white`) are not detected; Tailwind's default palette is removed in
 * globals.css, which closes the common path for those.
 */
import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const PALETTE_FILE = "src/game/palette.ts";

const SCANNED_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".css", ".scss"]);

export type ColorLiteralKind = "hex" | "numeric-hex" | "color-function";

export interface ColorLiteralFinding {
  readonly line: number;
  readonly column: number;
  readonly kind: ColorLiteralKind;
  readonly text: string;
}

export interface FileColorLiteralFinding extends ColorLiteralFinding {
  /** Repository-relative path with forward slashes. */
  readonly file: string;
}

const COLOR_LITERAL_PATTERNS: ReadonlyArray<{ kind: ColorLiteralKind; pattern: RegExp }> = [
  // `&` excludes HTML entities (&#123;); the trailing guard excludes ids like #fade-in.
  { kind: "hex", pattern: /(?<![\w&])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g },
  { kind: "numeric-hex", pattern: /\b0x(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6})\b/g },
  { kind: "color-function", pattern: /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\s*\(/gi },
];

export function findRawColorLiterals(source: string): ColorLiteralFinding[] {
  const findings: ColorLiteralFinding[] = [];
  source.split(/\r?\n/).forEach((lineText, index) => {
    for (const { kind, pattern } of COLOR_LITERAL_PATTERNS) {
      for (const match of lineText.matchAll(pattern)) {
        findings.push({ line: index + 1, column: (match.index ?? 0) + 1, kind, text: match[0] });
      }
    }
  });
  return findings.sort((a, b) => a.line - b.line || a.column - b.column);
}

export function scanForRawColorLiterals(rootDir: string): FileColorLiteralFinding[] {
  const findings: FileColorLiteralFinding[] = [];
  for (const absolutePath of walk(join(rootDir, "src"))) {
    const file = relative(rootDir, absolutePath).split(sep).join("/");
    if (file === PALETTE_FILE) continue;
    for (const finding of findRawColorLiterals(readFileSync(absolutePath, "utf8"))) {
      findings.push({ file, ...finding });
    }
  }
  return findings.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column);
}

function* walk(directory: string): Generator<string> {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) yield* walk(fullPath);
    else if (SCANNED_EXTENSIONS.has(extname(entry.name))) yield fullPath;
  }
}

function main(): void {
  const rootDir = fileURLToPath(new URL("..", import.meta.url));
  const findings = scanForRawColorLiterals(rootDir);
  if (findings.length === 0) {
    console.log(`palette: no raw color literals outside ${PALETTE_FILE}`);
    return;
  }
  for (const { file, line, column, kind, text } of findings) {
    console.error(`${file}:${line}:${column}  raw ${kind} color literal "${text}" — use ${PALETTE_FILE}`);
  }
  console.error(`palette: ${findings.length} raw color literal(s) found`);
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
