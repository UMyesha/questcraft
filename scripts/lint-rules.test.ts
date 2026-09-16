/**
 * Proves the src/domain purity rule in eslint.config.mjs actually fires. Without
 * this, a config typo would silently disable QuestCraft's core architectural rule.
 */
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
let eslint: ESLint;

beforeAll(() => {
  eslint = new ESLint({ cwd: repoRoot });
});

async function restrictedImports(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).filter((message) => message.ruleId === "no-restricted-imports");
}

const DOMAIN_FILE = "src/domain/quests/example.ts";

describe("src/domain purity rule", () => {
  it.each([
    'import { useState } from "react";',
    'import { createPortal } from "react-dom";',
    'import Phaser from "phaser";',
    'import { PrismaClient } from "@prisma/client";',
    'import { redirect } from "next/navigation";',
    'import { db } from "@/server/db";',
    'import { gameHost } from "@/game/GameHost";',
    'import { QuestBoard } from "@/components/overlays/QuestBoard";',
    'import { db } from "../../server/db";',
  ])("rejects %s", async (statement) => {
    expect((await restrictedImports(`${statement}\n`, DOMAIN_FILE)).length).toBeGreaterThan(0);
  }, 60_000);

  it("allows pure imports inside src/domain", async () => {
    const code = [
      'import { z } from "zod";',
      'import { topoRank } from "../graph/topo";',
      'import { levelFromXp } from "@/domain/xp/curve";',
      "",
    ].join("\n");
    expect(await restrictedImports(code, DOMAIN_FILE)).toEqual([]);
  }, 60_000);

  it("does not restrict those imports outside src/domain", async () => {
    expect(await restrictedImports('import Phaser from "phaser";\n', "src/game/scenes/Example.ts")).toEqual([]);
    expect(await restrictedImports('import { useState } from "react";\n', "src/components/Example.tsx")).toEqual([]);
  }, 60_000);
});
