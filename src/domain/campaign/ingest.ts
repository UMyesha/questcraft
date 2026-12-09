/**
 * `ingestCampaign` — where the engine takes over (docs/PLAN.md §O).
 *
 * Input: a campaign that has passed every gate. Output: the authoritative write
 * model, with every engine-owned value assigned here and nowhere else:
 *
 *  - XP from the difficulty rubric (the contract has no field for it);
 *  - `topoRank` by Kahn's algorithm, and integer grid coordinates by the
 *    deterministic layered layout;
 *  - `biome → mapKey`;
 *  - **the region unlock rule**: nothing in region n+1 can become available
 *    until region n's trial is complete. The generator never expresses this.
 *
 * Pure: identical input produces byte-identical output, which is snapshot-tested.
 *
 * Region gating is applied by ANALYSIS, not by decorating one "first" quest. A
 * region may have several entry quests, and an OR group can reach back to an
 * earlier region past the trial; either would be a bypass if only one quest
 * were gated. So every quest in region n+1 that is not already provably behind
 * region n's trial (see `gatedBy`) gets an engine prerequisite group on it, and
 * `validateWriteModel` then proves the result — no quest bypasses any gate, the
 * graph is still acyclic, and the whole campaign is still achievable.
 */
import { findCycle, type Edge } from "../graph/dag";
import { layoutDag } from "../graph/layout";
import { respectsTopology, topoRank } from "../graph/topo";
import { questXp } from "../quests/rubric";
import type { QuestDifficulty, QuestKind } from "../types";
import {
  MAP_KEY_BY_BIOME,
  locateQuests,
  type Biome,
  type CandidateCampaign,
  type CandidateQuest,
  type CandidateRegion,
  type GateIssue,
} from "./contract";
import { gatedBy, unachievable, type ProgressionNode } from "./progression";

export interface WritePrereqGroup {
  readonly requireCount: number;
  readonly label: string | null;
  readonly questKeys: readonly string[];
  /** True for groups the engine imposed (region gates), not the generator. */
  readonly engine: boolean;
}

export interface WriteQuest {
  readonly key: string;
  readonly regionKey: string;
  readonly chainKey: string;
  readonly orderIndex: number;
  readonly title: string;
  readonly flavorText: string;
  readonly objective: string;
  readonly acceptanceCriteria: readonly string[];
  readonly difficulty: QuestDifficulty;
  readonly kind: QuestKind;
  readonly estimatedMinutes: number;
  /** ENGINE: from the rubric. */
  readonly xpReward: number;
  /** ENGINE: longest-path layer; every prerequisite has a strictly lower rank. */
  readonly topoRank: number;
  /** ENGINE: tile coordinates. */
  readonly gridX: number;
  readonly gridY: number;
  readonly skillKeys: readonly string[];
  readonly prereqGroups: readonly WritePrereqGroup[];
}

export interface WriteChain {
  readonly key: string;
  readonly regionKey: string;
  readonly orderIndex: number;
  readonly title: string;
  readonly premise: string;
}

export interface WriteRegion {
  readonly key: string;
  readonly orderIndex: number;
  readonly title: string;
  readonly description: string;
  readonly biome: Biome;
  /** ENGINE: resolved from the biome, never from generated content. */
  readonly mapKey: string;
  readonly gridX: number;
  readonly gridY: number;
  /** ENGINE: the trial that seals this region. */
  readonly bossKey: string;
  /** ENGINE: the previous region's trial, which gates this one (null for the first). */
  readonly gateKey: string | null;
}

export interface WriteSkill {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  readonly tier: number;
  readonly gridX: number;
  readonly gridY: number;
  readonly requires: readonly string[];
}

export interface CampaignWriteModel {
  readonly title: string;
  readonly premise: string;
  readonly goalRestatement: string;
  readonly regions: readonly WriteRegion[];
  readonly chains: readonly WriteChain[];
  readonly quests: readonly WriteQuest[];
  readonly skills: readonly WriteSkill[];
}

/** Every edge of the final quest graph, engine gates included. */
export function writeModelEdges(model: CampaignWriteModel): Edge[] {
  return model.quests.flatMap((quest) =>
    quest.prereqGroups.flatMap((group) => group.questKeys.map((from) => ({ from, to: quest.key }))),
  );
}

function progressionNodes(model: CampaignWriteModel): ProgressionNode[] {
  return model.quests.map((quest) => ({
    key: quest.key,
    groups: quest.prereqGroups.map((group) => ({ requireCount: group.requireCount, members: group.questKeys })),
  }));
}

export function ingestCampaign(campaign: CandidateCampaign): CampaignWriteModel {
  const located = locateQuests(campaign);

  // The generator's own groups: AND for `requires`, OR for `requiresAnyOf`.
  const groupsByKey = new Map<string, WritePrereqGroup[]>(
    located.map(({ quest }) => [
      quest.key,
      [
        ...(quest.requires.length > 0
          ? [{ requireCount: quest.requires.length, label: null, questKeys: [...quest.requires], engine: false }]
          : []),
        ...(quest.requiresAnyOf.length > 0
          ? [{ requireCount: 1, label: "Any one of these", questKeys: [...quest.requiresAnyOf], engine: false }]
          : []),
      ],
    ]),
  );

  const bossKeys = campaign.regions.map(
    // Gate 3 proved exactly one trial per region before ingestion is reached.
    (region) => (region.chains.flatMap((chain) => chain.quests).find((quest) => quest.kind === "BOSS") as CandidateQuest).key,
  );

  // The region unlock rule, region by region, so each gate sees the ones before it.
  campaign.regions.forEach((region, r) => {
    if (r === 0) return;
    const gateKey = bossKeys[r - 1] as string;
    const gateTitle = (campaign.regions[r - 1] as CandidateRegion).title;
    const nodes: ProgressionNode[] = located.map(({ quest }) => ({
      key: quest.key,
      groups: (groupsByKey.get(quest.key) as WritePrereqGroup[]).map((group) => ({
        requireCount: group.requireCount,
        members: group.questKeys,
      })),
    }));
    const alreadyGated = gatedBy(nodes, gateKey);
    for (const { quest, regionIndex } of located) {
      if (regionIndex !== r || alreadyGated.has(quest.key)) continue;
      (groupsByKey.get(quest.key) as WritePrereqGroup[]).push({
        requireCount: 1,
        label: `Clear the trial of ${gateTitle}`,
        questKeys: [gateKey],
        engine: true,
      });
    }
  });

  const questKeys = located.map(({ quest }) => quest.key);
  const edges: Edge[] = located.flatMap(({ quest }) =>
    (groupsByKey.get(quest.key) as WritePrereqGroup[]).flatMap((group) => group.questKeys.map((from) => ({ from, to: quest.key }))),
  );
  const ranks = topoRank(questKeys, edges);
  const layout = layoutDag(questKeys.map((key) => ({ id: key, key })), edges);

  const skillKeys = campaign.skills.map((skill) => skill.key);
  const skillEdgeList: Edge[] = campaign.skills.flatMap((skill) => skill.requires.map((from) => ({ from, to: skill.key })));
  const skillRanks = topoRank(skillKeys, skillEdgeList);
  const skillLayout = layoutDag(skillKeys.map((key) => ({ id: key, key })), skillEdgeList);

  return {
    title: campaign.title,
    premise: campaign.premise,
    goalRestatement: campaign.goalRestatement,
    regions: campaign.regions.map((region, r) => ({
      key: region.key,
      orderIndex: r,
      title: region.title,
      description: region.description,
      biome: region.biome,
      mapKey: MAP_KEY_BY_BIOME[region.biome],
      gridX: 0,
      gridY: r,
      bossKey: bossKeys[r] as string,
      gateKey: r === 0 ? null : (bossKeys[r - 1] as string),
    })),
    chains: campaign.regions.flatMap((region) =>
      region.chains.map((chain, c) => ({
        key: chain.key,
        regionKey: region.key,
        orderIndex: c,
        title: chain.title,
        premise: chain.premise,
      })),
    ),
    quests: located.map(({ quest, regionIndex, chainIndex, questIndex }) => {
      const region = campaign.regions[regionIndex]!;
      const position = layout.get(quest.key)!;
      return {
        key: quest.key,
        regionKey: region.key,
        chainKey: region.chains[chainIndex]!.key,
        orderIndex: questIndex,
        title: quest.title,
        flavorText: quest.flavorText,
        objective: quest.objective,
        acceptanceCriteria: [...quest.acceptanceCriteria],
        difficulty: quest.difficulty,
        kind: quest.kind,
        estimatedMinutes: quest.estimatedMinutes,
        xpReward: questXp(quest.difficulty),
        topoRank: ranks.get(quest.key) as number,
        gridX: position.gridX,
        gridY: position.gridY,
        skillKeys: [...quest.skillKeys],
        prereqGroups: groupsByKey.get(quest.key) as WritePrereqGroup[],
      };
    }),
    skills: campaign.skills.map((skill) => {
      const position = skillLayout.get(skill.key)!;
      return {
        key: skill.key,
        name: skill.name,
        description: skill.description,
        tier: skillRanks.get(skill.key) as number,
        gridX: position.gridX,
        gridY: position.gridY,
        requires: [...skill.requires],
      };
    }),
  };
}

/**
 * The post-ingestion proof. Run on every write model before persistence: the
 * engine's own additions must not have broken anything, and no region can be
 * entered past its gate.
 */
export function validateWriteModel(model: CampaignWriteModel): GateIssue[] {
  const issues: GateIssue[] = [];
  const fail = (code: string, path: string, message: string) =>
    issues.push({ gate: "STRUCTURAL", code, path, message, repairable: false });

  const keys = model.quests.map((quest) => quest.key);
  const edges = writeModelEdges(model);
  const cycle = findCycle(keys, edges);
  if (cycle) fail("QUEST_CYCLE", "quests", `final graph has a cycle: ${cycle.join(" -> ")}`);

  const ranks = new Map(model.quests.map((quest) => [quest.key, quest.topoRank]));
  if (!respectsTopology(edges, ranks)) fail("TOPO_ORDER", "quests", "a prerequisite does not rank below its dependant");

  for (const quest of model.quests) {
    if (quest.xpReward !== questXp(quest.difficulty))
      fail("XP_NOT_RUBRIC", `quests.${quest.key}`, `"${quest.key}" carries ${quest.xpReward} XP, not the rubric's ${questXp(quest.difficulty)}`);
  }

  for (const region of model.regions) {
    const bosses = model.quests.filter((quest) => quest.regionKey === region.key && quest.kind === "BOSS");
    if (bosses.length !== 1 || bosses[0]?.key !== region.bossKey)
      fail("BOSS_COUNT", `regions.${region.key}`, `region "${region.key}" must have exactly one trial`);
  }

  if (!cycle) {
    const nodes = progressionNodes(model);
    const stuck = unachievable(nodes);
    if (stuck.length > 0) fail("UNACHIEVABLE", "quests", `cannot be completed: ${stuck.join(", ")}`);

    // Every earlier region's trial gates every quest of every later region.
    model.regions.forEach((gateRegion, g) => {
      const gated = gatedBy(nodes, gateRegion.bossKey);
      for (const quest of model.quests) {
        const regionIndex = model.regions.findIndex((region) => region.key === quest.regionKey);
        if (regionIndex > g && !gated.has(quest.key))
          fail("REGION_BYPASS", `quests.${quest.key}`, `"${quest.key}" can be reached without clearing "${gateRegion.bossKey}"`);
      }
    });
  }
  return issues;
}
