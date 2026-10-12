import { PrismaClient } from "@prisma/client";
import { hashPassword } from "@/server/password";

export const db = new PrismaClient();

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
