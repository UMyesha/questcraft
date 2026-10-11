/**
 * The architectural invariant, enforced independently of ESLint.
 *
 * src/domain decides every progression rule, so it must stay pure: no database,
 * renderer, UI framework, app layer, I/O, clock, or randomness. The ESLint zone
 * rule catches imports; this also catches ambient non-determinism, and keeps
 * working if the lint config is ever edited.
 */
import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const domainRoot = fileURLToPath(new URL(".", import.meta.url));

function* walk(directory: string): Generator<string> {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) yield* walk(fullPath);
    else if (extname(entry.name) === ".ts") yield fullPath;
  }
}

/** Implementation files only: tests legitimately import vitest. */
const sourceFiles = [...walk(domainRoot)].filter((file) => !file.endsWith(".test.ts"));

const read = (file: string) => ({
  path: relative(domainRoot, file).split(sep).join("/"),
  source: readFileSync(file, "utf8"),
});

const FORBIDDEN_IMPORTS: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: "Prisma", pattern: /from\s+["']@prisma\/client["']/ },
  { label: "Phaser", pattern: /from\s+["']phaser["']/ },
  { label: "React", pattern: /from\s+["']react(-dom)?["']/ },
  { label: "Next.js", pattern: /from\s+["']next(\/[\w-]+)?["']/ },
  { label: "the server layer", pattern: /from\s+["'](@\/server|\.\.?\/.*\/server)[\w/.-]*["']/ },
  { label: "the game layer", pattern: /from\s+["'](@\/game|\.\.?\/.*\/game)[\w/.-]*["']/ },
  { label: "the app layer", pattern: /from\s+["'](@\/app|\.\.?\/.*\/app)[\w/.-]*["']/ },
  { label: "components", pattern: /from\s+["'](@\/components|\.\.?\/.*\/components)[\w/.-]*["']/ },
  { label: "the AI layer", pattern: /from\s+["'](@\/ai|\.\.?\/.*\/ai)[\w/.-]*["']/ },
];

const FORBIDDEN_AMBIENT: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: "process.env (configuration is an input, not an ambient read)", pattern: /process\s*\.\s*env/ },
  { label: "Math.random (layout and ranking must be deterministic)", pattern: /Math\s*\.\s*random\s*\(/ },
  { label: "Date.now (time is an input, not an ambient read)", pattern: /Date\s*\.\s*now\s*\(/ },
  { label: "new Date", pattern: /new\s+Date\s*\(/ },
  { label: "fetch (no I/O in the domain)", pattern: /\bfetch\s*\(/ },
  { label: "require (no CommonJS loading)", pattern: /\brequire\s*\(/ },
  { label: "node: builtins (no I/O in the domain)", pattern: /from\s+["']node:/ },
];

describe("src/domain purity", () => {
  it("contains implementation files to check", () => {
    expect(sourceFiles.length).toBeGreaterThan(10);
  });

  it.each(FORBIDDEN_IMPORTS)("never imports $label", ({ pattern }) => {
    const offenders = sourceFiles
      .map(read)
      .filter((file) => pattern.test(file.source))
      .map((file) => file.path);
    expect(offenders).toEqual([]);
  });

  it.each(FORBIDDEN_AMBIENT)("never uses $label", ({ pattern }) => {
    const offenders = sourceFiles
      .map(read)
      .filter((file) => pattern.test(file.source))
      .map((file) => file.path);
    expect(offenders).toEqual([]);
  });

  it("imports nothing outside src/domain except type-only vocabulary", () => {
    // Every import must be relative (domain-internal); the domain has no
    // dependency on any alias or package at all.
    const offenders: string[] = [];
    for (const file of sourceFiles.map(read)) {
      for (const match of file.source.matchAll(/from\s+["']([^"']+)["']/g)) {
        const specifier = match[1] as string;
        if (!specifier.startsWith(".")) offenders.push(`${file.path} -> ${specifier}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
