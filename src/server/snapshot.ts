import type { Availability, PrereqGroup, QuestNode } from "@/domain/quests/availability";
import { evaluateAll } from "@/domain/quests/availability";
import { displayStateFor } from "@/domain/quests/view";
import type { QuestProgressStatus } from "@/domain/types";
import { levelFromXp } from "@/domain/xp/curve";
import { rankFromXp, type SkillRank } from "@/domain/xp/mastery";
import type {
  MasterySnapshot,
  QuestSnapshot,
  WorldSnapshot,
} from "@/domain/world/snapshot.types";
import { db } from "./db";
import { ownedCharacterWhere } from "./ownership";

/**
 * The snapshot adapter.
 *
 * THE DATABASE SUPPLIES FACTS; src/domain SUPPLIES RULES. Availability, level,
 * mastery rank and display state are all computed by the already-tested Phase 2
 * functions — this file only translates rows into the shapes those functions
 * expect. It must never become a second engine.
 */

type QuestRow = {
  id: string;
  key: string;
  title: string;
  prereqGroups: Array<{
    id: string;
    requireCount: number;
    label: string | null;
    edges: Array<{
      requiresQuestId: string | null;
      requiresSkillId: string | null;
      requiresRank: SkillRank | null;
    }>;
  }>;
};

function toQuestNode(quest: QuestRow): QuestNode {
  const prereqGroups: PrereqGroup[] = quest.prereqGroups.map((group) => ({
    id: group.id,
    requireCount: group.requireCount,
    label: group.label,
    edges: group.edges.map((edge) => ({
      ...(edge.requiresQuestId ? { requiresQuestId: edge.requiresQuestId } : {}),
      ...(edge.requiresSkillId ? { requiresSkillId: edge.requiresSkillId } : {}),
      ...(edge.requiresRank ? { requiresRank: edge.requiresRank } : {}),
    })),
  }));
  return { id: quest.id, key: quest.key, title: quest.title, prereqGroups };
}

export async function buildWorldSnapshot(userId: string): Promise<WorldSnapshot | null> {
  const character = await db.character.findFirst({
    where: ownedCharacterWhere(userId),
    select: {
      id: true,
      name: true,
      totalXp: true,
      trackedQuestId: true,
      hubTileX: true,
      hubTileY: true,
    },
  });
  if (!character) return null;

  const campaign = await db.campaign.findFirst({
    where: { characterId: character.id, status: "ACTIVE" },
    select: {
      id: true,
      title: true,
      status: true,
      skills: { select: { id: true }, orderBy: { key: "asc" } },
      regions: {
        orderBy: { orderIndex: "asc" },
        select: {
          id: true,
          chains: {
            orderBy: { orderIndex: "asc" },
            select: {
              quests: {
                orderBy: { orderIndex: "asc" },
                select: {
                  id: true,
                  key: true,
                  title: true,
                  prereqGroups: {
                    select: {
                      id: true,
                      requireCount: true,
                      label: true,
                      edges: {
                        select: { requiresQuestId: true, requiresSkillId: true, requiresRank: true },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  const [progressRows, masteryRows] = await Promise.all([
    db.questProgress.findMany({
      where: { characterId: character.id },
      select: { questId: true, status: true },
    }),
    db.skillMastery.findMany({
      where: { characterId: character.id },
      select: { skillId: true, xp: true },
    }),
  ]);

  const progressByQuestId = new Map<string, QuestProgressStatus>(
    progressRows.map((row) => [row.questId, row.status]),
  );
  const masteryBySkillId = new Map<string, SkillRank>(
    masteryRows.map((row) => [row.skillId, rankFromXp(row.xp)]),
  );

  const questRows = (campaign?.regions ?? []).flatMap((region) =>
    region.chains.flatMap((chain) => chain.quests.map((quest) => ({ regionId: region.id, quest }))),
  );
  const questNodes = questRows.map(({ quest }) => toQuestNode(quest));
  const questTitles = new Map(questRows.map(({ quest }) => [quest.id, quest.title]));

  const completedQuestIds = new Set(
    progressRows.filter((row) => row.status === "COMPLETED").map((row) => row.questId),
  );

  // The only place availability is decided — by the domain, once.
  const availabilityById: Map<string, Availability> = evaluateAll(questNodes, {
    completedQuestIds,
    masteryBySkillId,
    questTitles,
  });

  const quests: QuestSnapshot[] = questRows.map(({ quest }) => {
    const availability = availabilityById.get(quest.id) ?? { kind: "AVAILABLE" as const };
    const progress = progressByQuestId.get(quest.id) ?? null;
    return {
      questId: quest.id,
      title: quest.title,
      progress,
      availability,
      displayState: displayStateFor(progress, availability),
    };
  });

  const mastery: MasterySnapshot[] = masteryRows.map((row) => ({
    skillId: row.skillId,
    xp: row.xp,
    rank: rankFromXp(row.xp),
  }));

  // Projections of the domain's availability, not new rules: a region is
  // reachable once any of its quests is available or has been touched.
  const unlockedRegionIds = (campaign?.regions ?? [])
    .filter((region) =>
      region.chains.some((chain) =>
        chain.quests.some(
          (quest) =>
            availabilityById.get(quest.id)?.kind === "AVAILABLE" || progressByQuestId.has(quest.id),
        ),
      ),
    )
    .map((region) => region.id);

  const unlockedSkillIds = masteryRows.map((row) => row.skillId);

  return {
    character: {
      id: character.id,
      name: character.name,
      // Derived by the domain from the ledger-backed total, not re-implemented here.
      level: levelFromXp(character.totalXp).level,
      totalXp: character.totalXp,
      trackedQuestId: character.trackedQuestId,
      hubTileX: character.hubTileX,
      hubTileY: character.hubTileY,
    },
    campaign: campaign
      ? { id: campaign.id, title: campaign.title, status: campaign.status }
      : null,
    quests,
    mastery,
    unlockedRegionIds,
    unlockedSkillIds,
  };
}
