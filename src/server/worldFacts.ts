import { Prisma } from "@prisma/client";
import type { Availability, PrereqGroup, QuestNode } from "@/domain/quests/availability";
import { evaluateAll } from "@/domain/quests/availability";
import type {
  CampaignStatus,
  QuestDifficulty,
  QuestKind,
  QuestProgressStatus,
} from "@/domain/types";
import { levelFromXp } from "@/domain/xp/curve";
import { rankFromXp, type SkillRank } from "@/domain/xp/mastery";
import { toQuestSnapshot } from "@/domain/world/questFields";
import type { MasterySnapshot, WorldSnapshot } from "@/domain/world/snapshot.types";
import { db } from "./db";
import { ownedCharacterWhere } from "./ownership";
import type { Tx } from "./tx";

/**
 * One read of the world, used by both the snapshot adapter and the quest
 * service.
 *
 * THE DATABASE SUPPLIES FACTS; src/domain SUPPLIES RULES. Availability, level,
 * mastery rank, display state and affordances are all computed by the already
 * tested Phase 2 functions; this file only translates rows into the shapes
 * those functions expect, and it must never become a second engine.
 *
 * Sharing it matters more now that writes exist: the completion transaction
 * re-evaluates availability through the SAME loader the snapshot used, so a
 * quest the Quest Log showed as READY cannot be rejected as LOCKED by a
 * differently-written query (or vice versa).
 */

export type DbClient = typeof db | Tx;

interface PrereqGroupRow {
  id: string;
  requireCount: number;
  label: string | null;
  edges: Array<{
    requiresQuestId: string | null;
    requiresSkillId: string | null;
    requiresRank: SkillRank | null;
  }>;
}

export interface QuestFactRow {
  readonly id: string;
  readonly key: string;
  readonly title: string;
  readonly kind: QuestKind;
  readonly difficulty: QuestDifficulty;
  readonly acceptanceCriteria: readonly string[];
  readonly chainId: string;
  readonly regionId: string;
  readonly skillIds: readonly string[];
}

export interface ProgressFactRow {
  readonly id: string;
  readonly status: QuestProgressStatus;
  readonly version: number;
  readonly criteriaChecked: readonly string[];
}

export interface WorldFacts {
  readonly character: {
    readonly id: string;
    readonly name: string;
    readonly level: number;
    readonly totalXp: number;
    readonly trackedQuestId: string | null;
    readonly hubTileX: number;
    readonly hubTileY: number;
    /** The world revision; see WorldSnapshot.revision. */
    readonly revision: number;
  };
  readonly campaign: { readonly id: string; readonly title: string; readonly status: "DRAFT" | "ACTIVE" | "COMPLETED" | "ARCHIVED" } | null;
  readonly quests: readonly QuestFactRow[];
  readonly availabilityById: ReadonlyMap<string, Availability>;
  readonly progressByQuestId: ReadonlyMap<string, ProgressFactRow>;
  readonly completedQuestIds: ReadonlySet<string>;
  readonly masteryBySkillId: ReadonlyMap<string, { readonly xp: number; readonly rank: SkillRank }>;
  readonly skills: ReadonlyArray<{ readonly id: string; readonly name: string; readonly tier: number }>;
  readonly regions: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly orderIndex: number;
    readonly questIds: readonly string[];
  }>;
  readonly chains: ReadonlyArray<{ readonly id: string; readonly questIds: readonly string[] }>;
  /** One per region, in region order; the campaign-completion predicate's input. */
  readonly bossQuestIds: readonly string[];
}

function toQuestNode(quest: { id: string; key: string; title: string; prereqGroups: PrereqGroupRow[] }): QuestNode {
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

// Prisma.validator keeps the literal `true`s (so the result type is precise)
// while still checking the shape against the schema.
const CAMPAIGN_SELECT = Prisma.validator<Prisma.CampaignSelect>()({
  id: true,
  title: true,
  status: true,
  skills: {
    select: { id: true, name: true, tier: true },
    orderBy: [{ tier: "asc" }, { key: "asc" }],
  },
  regions: {
    orderBy: { orderIndex: "asc" },
    select: {
      id: true,
      title: true,
      orderIndex: true,
      chains: {
        orderBy: { orderIndex: "asc" },
        select: {
          id: true,
          quests: {
            orderBy: { orderIndex: "asc" },
            select: {
              id: true,
              key: true,
              title: true,
              kind: true,
              difficulty: true,
              acceptanceCriteria: true,
              skills: { select: { skillId: true } },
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
});

/**
 * The character's current campaign: the ACTIVE one, or — once it has been
 * cleared — the most recently completed one, so the world does not go blank the
 * moment a player finishes it. Nothing is actionable in a COMPLETED campaign;
 * the state machine refuses every transition that is not ACTIVE.
 */
async function loadCampaign(client: DbClient, characterId: string) {
  const active = await client.campaign.findFirst({
    where: { characterId, status: "ACTIVE" },
    select: CAMPAIGN_SELECT,
  });
  if (active) return active;
  return client.campaign.findFirst({
    where: { characterId, status: "COMPLETED" },
    orderBy: { updatedAt: "desc" },
    select: CAMPAIGN_SELECT,
  });
}

/**
 * The campaign graph: regions, chains, quests, prerequisite edges and skills.
 *
 * **Read OUTSIDE the completion transaction, on purpose.** Nothing in the quest
 * loop writes to any of these tables — a campaign's shape is fixed once it is
 * generated — but reading several hundred rows across six tables under
 * Serializable isolation is not free. PostgreSQL tracks predicate locks per
 * tuple only up to `max_pred_locks_per_transaction` (64 by default) and then
 * escalates to page and relation granularity, at which point two players
 * completing quests in entirely different campaigns conflict with each other
 * and one is aborted with 40001 for no real reason. Under parallel load that
 * exhausts the retry budget and turns into a visible failure.
 *
 * So the immutable graph is read first, and the transaction holds predicate
 * locks only on the rows that actually change: this character's progress,
 * mastery, ledger, character row and campaign status.
 */
export interface CampaignGraph {
  readonly campaign: { readonly id: string; readonly title: string } | null;
  readonly quests: readonly QuestFactRow[];
  readonly questNodes: readonly QuestNode[];
  readonly skills: ReadonlyArray<{ readonly id: string; readonly name: string; readonly tier: number }>;
  readonly regions: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly orderIndex: number;
    readonly questIds: readonly string[];
  }>;
  readonly chains: ReadonlyArray<{ readonly id: string; readonly questIds: readonly string[] }>;
  readonly bossQuestIds: readonly string[];
}

/** The rows the quest loop actually mutates. */
export interface MutableFacts {
  readonly character: WorldFacts["character"];
  readonly campaignStatus: CampaignStatus | null;
  readonly progressByQuestId: ReadonlyMap<string, ProgressFactRow>;
  readonly completedQuestIds: ReadonlySet<string>;
  readonly masteryBySkillId: ReadonlyMap<string, { readonly xp: number; readonly rank: SkillRank }>;
}

export async function loadCampaignGraph(
  client: DbClient,
  characterId: string,
): Promise<CampaignGraph> {
  const campaign = await loadCampaign(client, characterId);

  const quests: QuestFactRow[] = [];
  const questNodes: QuestNode[] = [];
  const regions: Array<{ id: string; title: string; orderIndex: number; questIds: string[] }> = [];
  const chains: Array<{ id: string; questIds: string[] }> = [];
  const bossQuestIds: string[] = [];

  for (const region of campaign?.regions ?? []) {
    const regionQuestIds: string[] = [];
    for (const chain of region.chains) {
      const chainQuestIds: string[] = [];
      for (const quest of chain.quests) {
        quests.push({
          id: quest.id,
          key: quest.key,
          title: quest.title,
          kind: quest.kind,
          difficulty: quest.difficulty,
          acceptanceCriteria: quest.acceptanceCriteria,
          chainId: chain.id,
          regionId: region.id,
          skillIds: quest.skills.map((link) => link.skillId),
        });
        questNodes.push(toQuestNode(quest));
        chainQuestIds.push(quest.id);
        regionQuestIds.push(quest.id);
        if (quest.kind === "BOSS") bossQuestIds.push(quest.id);
      }
      chains.push({ id: chain.id, questIds: chainQuestIds });
    }
    regions.push({
      id: region.id,
      title: region.title,
      orderIndex: region.orderIndex,
      questIds: regionQuestIds,
    });
  }

  return {
    campaign: campaign ? { id: campaign.id, title: campaign.title } : null,
    quests,
    questNodes,
    skills: campaign?.skills ?? [],
    regions,
    chains,
    bossQuestIds,
  };
}

/**
 * The mutable half, read inside the transaction. Ownership is in the WHERE
 * clause here too, so the transaction's own view of the character is scoped to
 * the session rather than trusted from an earlier read.
 */
export async function loadMutableFacts(
  client: DbClient,
  userId: string,
  campaignId: string | null,
): Promise<MutableFacts | null> {
  const character = await client.character.findFirst({
    where: ownedCharacterWhere(userId),
    select: {
      id: true,
      name: true,
      level: true,
      totalXp: true,
      trackedQuestId: true,
      hubTileX: true,
      hubTileY: true,
      revision: true,
    },
  });
  if (!character) return null;

  const [campaign, progressRows, masteryRows] = await Promise.all([
    campaignId === null
      ? Promise.resolve(null)
      : // Re-scoped to THIS character inside the transaction: a graph read
        // earlier, outside it, only counts if the campaign it describes is
        // still this character's. Campaign identity is immutable at the
        // database level, so a match here cannot go stale mid-transaction.
        client.campaign.findFirst({
          where: { id: campaignId, characterId: character.id },
          select: { status: true },
        }),
    client.questProgress.findMany({
      where: { characterId: character.id },
      select: { id: true, questId: true, status: true, version: true, criteriaChecked: true },
    }),
    client.skillMastery.findMany({
      where: { characterId: character.id },
      select: { skillId: true, xp: true },
    }),
  ]);

  return {
    character,
    campaignStatus: campaign?.status ?? null,
    progressByQuestId: new Map<string, ProgressFactRow>(
      progressRows.map((row) => [
        row.questId,
        {
          id: row.id,
          status: row.status,
          version: row.version,
          criteriaChecked: row.criteriaChecked,
        },
      ]),
    ),
    completedQuestIds: new Set(
      progressRows.filter((row) => row.status === "COMPLETED").map((row) => row.questId),
    ),
    masteryBySkillId: new Map(
      masteryRows.map((row) => [row.skillId, { xp: row.xp, rank: rankFromXp(row.xp) }]),
    ),
  };
}

/** Joins the two halves and lets the domain judge availability, once. */
export function assembleFacts(graph: CampaignGraph, mutable: MutableFacts): WorldFacts {
  const availabilityById = evaluateAll(graph.questNodes, {
    completedQuestIds: mutable.completedQuestIds,
    masteryBySkillId: new Map(
      [...mutable.masteryBySkillId].map(([id, entry]) => [id, entry.rank]),
    ),
    questTitles: new Map(graph.quests.map((quest) => [quest.id, quest.title])),
  });

  return {
    character: mutable.character,
    campaign:
      graph.campaign && mutable.campaignStatus
        ? { id: graph.campaign.id, title: graph.campaign.title, status: mutable.campaignStatus }
        : null,
    quests: graph.quests,
    availabilityById,
    progressByQuestId: mutable.progressByQuestId,
    completedQuestIds: mutable.completedQuestIds,
    masteryBySkillId: mutable.masteryBySkillId,
    skills: graph.skills,
    regions: graph.regions,
    chains: graph.chains,
    bossQuestIds: graph.bossQuestIds,
  };
}

export async function loadWorldFacts(
  client: DbClient,
  userId: string,
): Promise<WorldFacts | null> {
  const owner = await client.character.findFirst({
    where: ownedCharacterWhere(userId),
    select: { id: true },
  });
  if (!owner) return null;

  const graph = await loadCampaignGraph(client, owner.id);
  const mutable = await loadMutableFacts(client, userId, graph.campaign?.id ?? null);
  return mutable ? assembleFacts(graph, mutable) : null;
}

/** The wire shape, assembled from facts the domain has already judged. */
export function toWorldSnapshot(facts: WorldFacts): WorldSnapshot {
  const campaignStatus = facts.campaign?.status ?? "ARCHIVED";
  const quests = facts.quests.map((quest) =>
    toQuestSnapshot(
      {
        questId: quest.id,
        title: quest.title,
        kind: quest.kind,
        regionId: quest.regionId,
        progress: facts.progressByQuestId.get(quest.id)?.status ?? null,
        availability: facts.availabilityById.get(quest.id) ?? { kind: "AVAILABLE" },
        acceptanceCriteria: quest.acceptanceCriteria,
      },
      { campaignStatus, trackedQuestId: facts.character.trackedQuestId },
    ),
  );

  const mastery: MasterySnapshot[] = [...facts.masteryBySkillId]
    .map(([skillId, entry]) => ({ skillId, xp: entry.xp, rank: entry.rank }))
    .sort((a, b) => a.skillId.localeCompare(b.skillId));

  // Projections of the domain's availability, not new rules: a region is
  // reachable once any of its quests is available or has been touched.
  const regions = facts.regions.map((region) => ({
    id: region.id,
    title: region.title,
    orderIndex: region.orderIndex,
    unlocked: region.questIds.some(
      (questId) =>
        facts.availabilityById.get(questId)?.kind === "AVAILABLE" ||
        facts.progressByQuestId.has(questId),
    ),
  }));

  // A skill is visible once the character has trained it, and the first tier is
  // visible from the start so the Academy is never an empty room.
  const skills = facts.skills.map((skill) => ({
    id: skill.id,
    name: skill.name,
    tier: skill.tier,
    unlocked: facts.masteryBySkillId.has(skill.id) || skill.tier === 0,
  }));

  return {
    revision: facts.character.revision,
    character: {
      id: facts.character.id,
      name: facts.character.name,
      // Derived by the domain from the ledger-backed total, not re-implemented here.
      level: levelFromXp(facts.character.totalXp).level,
      totalXp: facts.character.totalXp,
      trackedQuestId: facts.character.trackedQuestId,
      hubTileX: facts.character.hubTileX,
      hubTileY: facts.character.hubTileY,
    },
    campaign: facts.campaign
      ? { id: facts.campaign.id, title: facts.campaign.title, status: facts.campaign.status }
      : null,
    quests,
    regions,
    skills,
    mastery,
    unlockedRegionIds: regions.filter((region) => region.unlocked).map((region) => region.id),
    unlockedSkillIds: skills.filter((skill) => skill.unlocked).map((skill) => skill.id),
  };
}
