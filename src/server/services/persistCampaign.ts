import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { CampaignWriteModel } from "@/domain/campaign/ingest";
import type { Tx } from "../tx";

/**
 * `persistCampaign` — the write model, written verbatim, in the caller's
 * transaction.
 *
 * Deliberately dumb (docs/PLAN.md §O): it resolves keys to ids and inserts.
 * There is no conditional about game rules here — XP, ranks, coordinates and
 * the region gates were all decided by `ingestCampaign`. If a rule ever needs
 * to be expressed in this file, the boundary has leaked.
 *
 * Ids are assigned up front so the whole graph is a handful of `createMany`
 * statements, not one round trip per row. Nothing here grants XP.
 */
export interface PersistedCampaign {
  readonly campaignId: string;
  readonly questIdByKey: ReadonlyMap<string, string>;
}

export async function persistCampaign(
  tx: Tx,
  input: {
    readonly characterId: string;
    readonly goalText: string;
    readonly source: "LLM" | "TEMPLATE" | "FIXTURE";
    readonly model: CampaignWriteModel;
  },
): Promise<PersistedCampaign> {
  const { model } = input;
  const campaignId = randomUUID();
  const regionIdByKey = new Map(model.regions.map((region) => [region.key, randomUUID()]));
  const chainIdByKey = new Map(model.chains.map((chain) => [chain.key, randomUUID()]));
  const questIdByKey = new Map(model.quests.map((quest) => [quest.key, randomUUID()]));
  const skillIdByKey = new Map(model.skills.map((skill) => [skill.key, randomUUID()]));
  const id = (map: ReadonlyMap<string, string>, key: string): string => {
    const found = map.get(key);
    // validateWriteModel already proved every reference resolves; this is a tripwire.
    if (!found) throw new Error(`persistCampaign: unresolved key ${key}`);
    return found;
  };

  await tx.campaign.create({
    data: {
      id: campaignId,
      characterId: input.characterId,
      title: model.title,
      premise: model.premise,
      goalText: input.goalText,
      goalRestatement: model.goalRestatement,
      status: "ACTIVE",
      source: input.source,
    },
  });

  await tx.region.createMany({
    data: model.regions.map((region) => ({
      id: id(regionIdByKey, region.key),
      campaignId,
      key: region.key,
      title: region.title,
      description: region.description,
      biome: region.biome,
      orderIndex: region.orderIndex,
      gridX: region.gridX,
      gridY: region.gridY,
      mapKey: region.mapKey,
    })),
  });

  await tx.questChain.createMany({
    data: model.chains.map((chain) => ({
      id: id(chainIdByKey, chain.key),
      regionId: id(regionIdByKey, chain.regionKey),
      key: chain.key,
      title: chain.title,
      premise: chain.premise,
      orderIndex: chain.orderIndex,
    })),
  });

  await tx.skill.createMany({
    data: model.skills.map((skill) => ({
      id: id(skillIdByKey, skill.key),
      campaignId,
      key: skill.key,
      name: skill.name,
      description: skill.description,
      tier: skill.tier,
      gridX: skill.gridX,
      gridY: skill.gridY,
    })),
  });

  const skillEdges = model.skills.flatMap((skill) =>
    skill.requires.map((required) => ({ skillId: id(skillIdByKey, skill.key), requiresSkillId: id(skillIdByKey, required) })),
  );
  if (skillEdges.length > 0) await tx.skillPrereqEdge.createMany({ data: skillEdges });

  await tx.quest.createMany({
    data: model.quests.map((quest) => ({
      id: id(questIdByKey, quest.key),
      chainId: id(chainIdByKey, quest.chainKey),
      key: quest.key,
      title: quest.title,
      flavorText: quest.flavorText,
      objective: quest.objective,
      acceptanceCriteria: [...quest.acceptanceCriteria],
      difficulty: quest.difficulty,
      kind: quest.kind,
      xpReward: quest.xpReward,
      topoRank: quest.topoRank,
      gridX: quest.gridX,
      gridY: quest.gridY,
      estimatedMinutes: quest.estimatedMinutes,
      orderIndex: quest.orderIndex,
    })),
  });

  await tx.questSkill.createMany({
    data: model.quests.flatMap((quest) =>
      quest.skillKeys.map((skillKey) => ({ questId: id(questIdByKey, quest.key), skillId: id(skillIdByKey, skillKey) })),
    ),
  });

  const groups: Prisma.PrereqGroupCreateManyInput[] = [];
  const edges: Prisma.QuestPrereqEdgeCreateManyInput[] = [];
  for (const quest of model.quests) {
    for (const group of quest.prereqGroups) {
      const groupId = randomUUID();
      groups.push({ id: groupId, questId: id(questIdByKey, quest.key), requireCount: group.requireCount, label: group.label });
      for (const required of group.questKeys) edges.push({ groupId, requiresQuestId: id(questIdByKey, required) });
    }
  }
  if (groups.length > 0) await tx.prereqGroup.createMany({ data: groups });
  if (edges.length > 0) await tx.questPrereqEdge.createMany({ data: edges });

  return { campaignId, questIdByKey };
}
