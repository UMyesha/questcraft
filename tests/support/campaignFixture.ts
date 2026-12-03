import { db } from "./db";

/**
 * The campaign fixture, shared by the Vitest integration suites and the
 * Playwright runner.
 *
 * It imports nothing from a test framework on purpose: Playwright must not pull
 * Vitest into its process, and the integration helpers add their own
 * assertions on top.
 */
export interface QuestLoopCampaign {
  campaignId: string;
  skillIds: { focus: string; flow: string };
  regionIds: { first: string; second: string };
  chainIds: { opening: string; closing: string; sideRoad: string };
  questIds: { root: string; second: string; bossA: string; bossB: string; side: string };
}

/**
 * A campaign shaped for the quest loop: two regions, each ending in a boss, so
 * chain, region and campaign bonuses can all be reached, and the XP values
 * cross both a level boundary and a mastery-rank threshold.
 *
 *   Region I  — opening: root (EASY, focus+flow) → second (HARD, focus) → bossA (BOSS, focus)
 *   Region II — closing: bossB (BOSS, flow), gated on bossA
 *
 * Running totals, all from the rubric: 60 → 310 (level 2) → 1560 after bossA's
 * chain and region bonuses (level 4), and focus crosses into APPRENTICE there.
 */
export async function createQuestLoopCampaign(characterId: string): Promise<QuestLoopCampaign> {
  const campaign = await db.campaign.create({
    data: {
      characterId,
      title: "The Loop",
      premise: "A road with an end.",
      goalText: "finish something",
      goalRestatement: "Finish something.",
      status: "ACTIVE",
      source: "FIXTURE",
      skills: {
        create: [
          { key: "focus", name: "Focus", description: "Attention held.", tier: 0, gridX: 0, gridY: 0 },
          { key: "flow", name: "Flow", description: "Momentum kept.", tier: 1, gridX: 1, gridY: 0 },
        ],
      },
      regions: {
        create: [
          {
            key: "first",
            title: "First Reach",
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
                        acceptanceCriteria: ["read the rite", "write it down"],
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
                        key: "second",
                        title: "Second Quest",
                        flavorText: "Further in.",
                        objective: "Continue.",
                        acceptanceCriteria: ["do the work"],
                        difficulty: "HARD",
                        kind: "STANDARD",
                        xpReward: 250,
                        topoRank: 1,
                        gridX: 0,
                        gridY: 1,
                        estimatedMinutes: 90,
                        orderIndex: 1,
                      },
                      {
                        key: "boss-a",
                        title: "Trial of the First Reach",
                        flavorText: "A sealed decree.",
                        objective: "Prove it.",
                        acceptanceCriteria: ["prove it"],
                        difficulty: "BOSS",
                        kind: "BOSS",
                        xpReward: 600,
                        topoRank: 2,
                        gridX: 0,
                        gridY: 2,
                        estimatedMinutes: 180,
                        orderIndex: 2,
                      },
                    ],
                  },
                },
                {
                  /*
                   * A branch off `root`, so two quests can be available at the
                   * same time — which a straight line can never produce, and
                   * which the concurrency tests need. It is in Region I on
                   * purpose: a branch at the END of the campaign would race
                   * against the boss that closes the campaign, and the loser
                   * would be refused as E_CAMPAIGN_INACTIVE rather than
                   * demonstrating anything about lost updates.
                   */
                  key: "side-road",
                  title: "Side Road",
                  premise: "A detour.",
                  orderIndex: 1,
                  quests: {
                    create: [
                      {
                        key: "side",
                        title: "Side Quest",
                        flavorText: "Off the path.",
                        objective: "Wander.",
                        acceptanceCriteria: ["wander"],
                        difficulty: "STANDARD",
                        kind: "STANDARD",
                        xpReward: 120,
                        topoRank: 1,
                        gridX: 1,
                        gridY: 1,
                        estimatedMinutes: 60,
                        orderIndex: 0,
                      },
                    ],
                  },
                },
              ],
            },
          },
          {
            key: "second-region",
            title: "Second Reach",
            description: "Beyond the gate.",
            biome: "FOREST",
            orderIndex: 1,
            gridX: 1,
            gridY: 0,
            mapKey: "forest",
            chains: {
              create: [
                {
                  key: "closing",
                  title: "Closing",
                  premise: "The end of the road.",
                  orderIndex: 0,
                  quests: {
                    create: [
                      {
                        key: "boss-b",
                        title: "Trial of the Second Reach",
                        flavorText: "The last decree.",
                        objective: "Finish it.",
                        acceptanceCriteria: ["finish it"],
                        difficulty: "BOSS",
                        kind: "BOSS",
                        xpReward: 600,
                        topoRank: 3,
                        gridX: 1,
                        gridY: 1,
                        estimatedMinutes: 180,
                        orderIndex: 0,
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
      skills: { select: { id: true, key: true } },
      regions: {
        orderBy: { orderIndex: "asc" },
        select: {
          id: true,
          key: true,
          chains: { select: { id: true, key: true, quests: { select: { id: true, key: true } } } },
        },
      },
    },
  });

  const skill = (key: string) => campaign.skills.find((entry) => entry.key === key)!.id;
  const allChains = campaign.regions.flatMap((region) => region.chains);
  const chain = (key: string) => allChains.find((entry) => entry.key === key)!.id;
  const allQuests = allChains.flatMap((entry) => entry.quests);
  const quest = (key: string) => allQuests.find((entry) => entry.key === key)!.id;

  const questIds = {
    root: quest("root"),
    second: quest("second"),
    bossA: quest("boss-a"),
    bossB: quest("boss-b"),
    side: quest("side"),
  };
  const skillIds = { focus: skill("focus"), flow: skill("flow") };

  // Which skills each quest trains.
  await db.questSkill.createMany({
    data: [
      { questId: questIds.root, skillId: skillIds.focus },
      { questId: questIds.root, skillId: skillIds.flow },
      { questId: questIds.second, skillId: skillIds.focus },
      { questId: questIds.bossA, skillId: skillIds.focus },
      { questId: questIds.bossB, skillId: skillIds.flow },
      { questId: questIds.side, skillId: skillIds.focus },
    ],
  });

  // Root forks into `second` and `side`; the main line then runs to bossB.
  for (const [questId, requiresQuestId] of [
    [questIds.second, questIds.root],
    [questIds.bossA, questIds.second],
    [questIds.bossB, questIds.bossA],
    [questIds.side, questIds.root],
  ] as const) {
    await db.prereqGroup.create({
      data: { questId, requireCount: 1, edges: { create: [{ requiresQuestId }] } },
    });
  }

  return {
    campaignId: campaign.id,
    skillIds,
    regionIds: {
      first: campaign.regions[0]!.id,
      second: campaign.regions[1]!.id,
    },
    chainIds: { opening: chain("opening"), closing: chain("closing"), sideRoad: chain("side-road") },
    questIds,
  };
}

