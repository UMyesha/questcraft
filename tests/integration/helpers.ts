import { expect } from "vitest";
import type { WorldPatch } from "@/domain/world/snapshot.types";
import type { QuestResult } from "@/server/services/questService";
import { auditCharacter } from "@/server/services/auditService";
import { hashPassword } from "@/server/password";
import { db } from "../support/db";

export { db };
export {
  createQuestLoopCampaign,
  type QuestLoopCampaign,
} from "../support/campaignFixture";

/**
 * The reconciliation gate. Every progression scenario ends with this: if the
 * projections ever stop matching the append-only ledger, the test that caused
 * it fails, naming the drift.
 */
export async function expectLedgerConsistent(characterId: string): Promise<void> {
  const audit = await auditCharacter(characterId);
  expect(audit.drift, `ledger drift for ${characterId}`).toEqual([]);
  expect(audit.consistent).toBe(true);
}

/** Audits every character in the database — used from `afterEach`. */
export async function expectEveryLedgerConsistent(): Promise<void> {
  const characters = await db.character.findMany({ select: { id: true } });
  for (const character of characters) await expectLedgerConsistent(character.id);
}

/** Both accept a promise, so a forgotten `await` cannot silently pass. */
export async function expectOk(result: QuestResult | Promise<QuestResult>): Promise<WorldPatch> {
  const settled = await result;
  if (!settled.ok) throw new Error(`expected ok, got ${settled.error}`);
  return settled.value;
}

export async function expectErr(result: QuestResult | Promise<QuestResult>): Promise<string> {
  const settled = await result;
  if (settled.ok) throw new Error("expected an error, got a patch");
  return settled.error;
}

/**
 * Wipes everything game-related. User and Trophy are the only roots: every other
 * table cascades from one of them, which is itself worth asserting.
 */
export async function resetDatabase(): Promise<void> {
  await db.$executeRawUnsafe('TRUNCATE "User", "Trophy" RESTART IDENTITY CASCADE');
}

let uniqueCounter = 0;
export function uniqueEmail(prefix = "player"): string {
  uniqueCounter += 1;
  return `${prefix}-${uniqueCounter}-${Date.now()}@questcraft.test`;
}

export const TEST_PASSWORD = "a-sufficiently-long-password";

export async function createUser(email = uniqueEmail()): Promise<{ id: string; email: string }> {
  const user = await db.user.create({
    data: { email, passwordHash: await hashPassword(TEST_PASSWORD) },
    select: { id: true, email: true },
  });
  return { id: user.id, email: user.email as string };
}

export async function createCharacter(
  userId: string,
  overrides: Partial<{ name: string; spriteKey: string; totalXp: number; level: number }> = {},
): Promise<{ id: string }> {
  return db.character.create({
    data: {
      userId,
      name: overrides.name ?? "Tester",
      spriteKey: overrides.spriteKey ?? "ninja-green",
      totalXp: overrides.totalXp ?? 0,
      level: overrides.level ?? 1,
    },
    select: { id: true },
  });
}

export interface TinyCampaign {
  campaignId: string;
  skillId: string;
  questIds: { root: string; gated: string; orGated: string };
}

/**
 * A minimal but real campaign graph: one region, one chain, three quests wired
 * with an AND group and an OR group, plus a skill. Enough to prove the snapshot
 * mapping without depending on the full fixture.
 */
export async function createTinyCampaign(characterId: string): Promise<TinyCampaign> {
  const campaign = await db.campaign.create({
    data: {
      characterId,
      title: "Test Path",
      premise: "A tiny road.",
      goalText: "learn testing",
      goalRestatement: "Learn testing.",
      status: "ACTIVE",
      source: "FIXTURE",
      skills: {
        create: [{ key: "focus", name: "Focus", description: "Attention held.", tier: 0, gridX: 0, gridY: 0 }],
      },
      regions: {
        create: [
          {
            key: "start",
            title: "Starting Meadow",
            description: "Where it begins.",
            biome: "MEADOW",
            orderIndex: 0,
            gridX: 0,
            gridY: 0,
            mapKey: "meadow",
            chains: {
              create: [
                {
                  key: "opening",
                  title: "Opening",
                  premise: "First steps.",
                  orderIndex: 0,
                  quests: {
                    create: [
                      {
                        key: "root",
                        title: "Root Quest",
                        flavorText: "The first rite.",
                        objective: "Begin.",
                        acceptanceCriteria: ["started"],
                        difficulty: "EASY",
                        kind: "STANDARD",
                        xpReward: 60,
                        topoRank: 0,
                        gridX: 0,
                        gridY: 0,
                        estimatedMinutes: 30,
                        orderIndex: 0,
                      },
                      {
                        key: "gated",
                        title: "Gated Quest",
                        flavorText: "Beyond the gate.",
                        objective: "Continue.",
                        acceptanceCriteria: ["done"],
                        difficulty: "STANDARD",
                        kind: "STANDARD",
                        xpReward: 120,
                        topoRank: 1,
                        gridX: 0,
                        gridY: 1,
                        estimatedMinutes: 45,
                        orderIndex: 1,
                      },
                      {
                        key: "or-gated",
                        title: "Either Way",
                        flavorText: "Two roads.",
                        objective: "Choose.",
                        acceptanceCriteria: ["done"],
                        difficulty: "STANDARD",
                        kind: "STANDARD",
                        xpReward: 120,
                        topoRank: 1,
                        gridX: 1,
                        gridY: 1,
                        estimatedMinutes: 45,
                        orderIndex: 2,
                      },
                    ],
                  },
                },
              ],
            },
          },
        ],
      },
    },
    select: {
      id: true,
      skills: { select: { id: true } },
      regions: { select: { chains: { select: { quests: { select: { id: true, key: true } } } } } },
    },
  });

  const quests = campaign.regions[0]!.chains[0]!.quests;
  const byKey = (key: string) => quests.find((quest) => quest.key === key)!.id;
  const questIds = { root: byKey("root"), gated: byKey("gated"), orGated: byKey("or-gated") };

  // AND: `gated` needs `root`.
  await db.prereqGroup.create({
    data: {
      questId: questIds.gated,
      requireCount: 1,
      edges: { create: [{ requiresQuestId: questIds.root }] },
    },
  });
  // OR: `or-gated` needs either of the other two.
  await db.prereqGroup.create({
    data: {
      questId: questIds.orGated,
      requireCount: 1,
      label: "Either road",
      edges: { create: [{ requiresQuestId: questIds.root }, { requiresQuestId: questIds.gated }] },
    },
  });

  return { campaignId: campaign.id, skillId: campaign.skills[0]!.id, questIds };
}
