/**
 * Deterministic fixture seed.
 *
 * Every row has a derived, stable id, so seeding twice updates in place instead
 * of duplicating the graph. Engine-assigned values (XP reward, topological rank,
 * grid coordinates) are computed by the Phase 2 domain functions — the seed is
 * an adapter like any other, not a second engine.
 *
 * This is fixture data only. AI campaign generation arrives in Phase 6.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PrismaClient, type Biome, type QuestDifficulty, type QuestKind, type TrophyKind } from "@prisma/client";
import { assertAcyclic, type Edge } from "../src/domain/graph/dag";
import { layoutDag } from "../src/domain/graph/layout";
import { topoRank } from "../src/domain/graph/topo";
import { questXp } from "../src/domain/quests/rubric";
import { hashPassword } from "../src/server/password";

interface FixtureQuest {
  key: string;
  title: string;
  flavorText: string;
  objective: string;
  acceptanceCriteria: string[];
  difficulty: QuestDifficulty;
  kind: QuestKind;
  estimatedMinutes: number;
  skillKeys: string[];
  requires?: string[];
  requiresAnyOf?: string[];
  requiresCount?: number;
  requiresLabel?: string;
}

interface FixtureChain {
  key: string;
  title: string;
  premise: string;
  quests: FixtureQuest[];
}

interface FixtureRegion {
  key: string;
  title: string;
  description: string;
  biome: Biome;
  chains: FixtureChain[];
}

interface Fixture {
  key: string;
  title: string;
  premise: string;
  goalText: string;
  goalRestatement: string;
  skills: Array<{ key: string; name: string; description: string; requires: string[] }>;
  regions: FixtureRegion[];
  trophies: Array<{ key: string; kind: TrophyKind; name: string; description: string; rarity: string }>;
}

const db = new PrismaClient();

const DEMO_EMAIL = "demo@questcraft.dev";
/** Biome → hub/region tileset, resolved by the engine, never by content. */
const MAP_KEY_BY_BIOME: Record<Biome, string> = {
  MEADOW: "meadow",
  FOREST: "forest",
  MOUNTAIN: "mountain",
  COAST: "coast",
  RUINS: "ruins",
  CITADEL: "citadel",
};

const id = (prefix: string, ...parts: string[]) => `${prefix}_${parts.join("_")}`;

function loadFixture(): Fixture {
  const path = fileURLToPath(new URL("./fixtures/campaigns/python-path.json", import.meta.url));
  return JSON.parse(readFileSync(path, "utf8")) as Fixture;
}

function demoPassword(): string | null {
  const fromEnv = process.env.SEED_DEMO_PASSWORD;
  if (fromEnv) return fromEnv;
  // Never invent a password for a production database.
  if (process.env.NODE_ENV === "production") return null;
  return "guildmaster-demo-2026";
}

async function main(): Promise<void> {
  const fixture = loadFixture();
  const campaignId = id("cmp", fixture.key);

  const password = demoPassword();
  if (!password) {
    console.log("seed: refusing to create the demo account in production without SEED_DEMO_PASSWORD");
    return;
  }

  // ── Flatten the fixture and let the domain assign the engine values ──
  const quests = fixture.regions.flatMap((region) =>
    region.chains.flatMap((chain) =>
      chain.quests.map((quest) => ({ ...quest, regionKey: region.key, chainKey: chain.key })),
    ),
  );
  const questKeys = quests.map((quest) => quest.key);
  const questEdges: Edge[] = quests.flatMap((quest) =>
    [...(quest.requires ?? []), ...(quest.requiresAnyOf ?? [])].map((from) => ({ from, to: quest.key })),
  );
  assertAcyclic(questKeys, questEdges);
  const questRanks = topoRank(questKeys, questEdges);
  const questLayout = layoutDag(
    quests.map((quest) => ({ id: quest.key, key: quest.key })),
    questEdges,
  );

  const skillKeys = fixture.skills.map((skill) => skill.key);
  const skillEdges: Edge[] = fixture.skills.flatMap((skill) =>
    skill.requires.map((from) => ({ from, to: skill.key })),
  );
  assertAcyclic(skillKeys, skillEdges);
  const skillRanks = topoRank(skillKeys, skillEdges);
  const skillLayout = layoutDag(
    fixture.skills.map((skill) => ({ id: skill.key, key: skill.key })),
    skillEdges,
  );

  // ── Demo account ──
  const passwordHash = await hashPassword(password);
  const user = await db.user.upsert({
    where: { email: DEMO_EMAIL },
    create: { id: id("usr", fixture.key), email: DEMO_EMAIL, name: "Demo Adventurer", passwordHash },
    update: { passwordHash },
    select: { id: true },
  });

  const character = await db.character.upsert({
    where: { userId: user.id },
    create: { id: id("chr", fixture.key), userId: user.id, name: "Nin", spriteKey: "ninja-green" },
    update: {},
    select: { id: true },
  });

  // ── Trophies ──
  for (const trophy of fixture.trophies) {
    const data = { kind: trophy.kind, name: trophy.name, description: trophy.description, rarity: trophy.rarity };
    await db.trophy.upsert({
      where: { key: trophy.key },
      create: { id: id("trp", trophy.key), key: trophy.key, ...data },
      update: data,
    });
  }

  // ── The demo campaign: published once, then immutable ──
  // A published campaign graph cannot be changed in place (the database refuses
  // it — see the Phase 6 migration), so a second seed leaves it exactly as it
  // is, along with any progress the demo character has made through it.
  const published = await db.campaign.findUnique({ where: { id: campaignId }, select: { id: true } });
  if (published) {
    console.log(`seed: ${fixture.title} is already published; demo account ${DEMO_EMAIL} refreshed`);
    return;
  }
  const campaignData = {
    characterId: character.id,
    title: fixture.title,
    premise: fixture.premise,
    goalText: fixture.goalText,
    goalRestatement: fixture.goalRestatement,
    status: "ACTIVE" as const,
    source: "FIXTURE" as const,
  };
  await db.campaign.upsert({
    where: { id: campaignId },
    create: { id: campaignId, ...campaignData },
    update: campaignData,
  });

  // ── Skills ──
  for (const skill of fixture.skills) {
    const position = skillLayout.get(skill.key);
    const data = {
      campaignId,
      key: skill.key,
      name: skill.name,
      description: skill.description,
      tier: skillRanks.get(skill.key) ?? 0,
      gridX: position?.gridX ?? 0,
      gridY: position?.gridY ?? 0,
    };
    await db.skill.upsert({
      where: { id: id("skl", fixture.key, skill.key) },
      create: { id: id("skl", fixture.key, skill.key), ...data },
      update: data,
    });
  }

  await db.skillPrereqEdge.deleteMany({ where: { skill: { campaignId } } });
  if (skillEdges.length > 0) {
    await db.skillPrereqEdge.createMany({
      data: skillEdges.map((edge) => ({
        id: id("sed", fixture.key, edge.from, edge.to),
        skillId: id("skl", fixture.key, edge.to),
        requiresSkillId: id("skl", fixture.key, edge.from),
      })),
    });
  }

  // ── Regions, chains, quests ──
  for (const [regionIndex, region] of fixture.regions.entries()) {
    const regionId = id("rgn", fixture.key, region.key);
    const regionData = {
      campaignId,
      key: region.key,
      title: region.title,
      description: region.description,
      biome: region.biome,
      orderIndex: regionIndex,
      gridX: 0,
      gridY: regionIndex,
      mapKey: MAP_KEY_BY_BIOME[region.biome],
    };
    await db.region.upsert({ where: { id: regionId }, create: { id: regionId, ...regionData }, update: regionData });

    for (const [chainIndex, chain] of region.chains.entries()) {
      const chainId = id("chn", fixture.key, chain.key);
      const chainData = {
        regionId,
        key: chain.key,
        title: chain.title,
        premise: chain.premise,
        orderIndex: chainIndex,
      };
      await db.questChain.upsert({ where: { id: chainId }, create: { id: chainId, ...chainData }, update: chainData });

      for (const [questIndex, quest] of chain.quests.entries()) {
        const questId = id("qst", fixture.key, quest.key);
        const position = questLayout.get(quest.key);
        const questData = {
          chainId,
          key: quest.key,
          title: quest.title,
          flavorText: quest.flavorText,
          objective: quest.objective,
          acceptanceCriteria: quest.acceptanceCriteria,
          difficulty: quest.difficulty,
          kind: quest.kind,
          // ENGINE-assigned from the rubric, never from the fixture.
          xpReward: questXp(quest.difficulty),
          topoRank: questRanks.get(quest.key) ?? 0,
          gridX: position?.gridX ?? 0,
          gridY: position?.gridY ?? 0,
          estimatedMinutes: quest.estimatedMinutes,
          orderIndex: questIndex,
        };
        await db.quest.upsert({ where: { id: questId }, create: { id: questId, ...questData }, update: questData });
      }
    }
  }

  // ── Quest↔skill links and prerequisite groups (rebuilt wholesale) ──
  await db.questSkill.deleteMany({ where: { quest: { chain: { region: { campaignId } } } } });
  await db.questSkill.createMany({
    data: quests.flatMap((quest) =>
      quest.skillKeys.map((skillKey) => ({
        questId: id("qst", fixture.key, quest.key),
        skillId: id("skl", fixture.key, skillKey),
      })),
    ),
  });

  await db.prereqGroup.deleteMany({ where: { quest: { chain: { region: { campaignId } } } } });
  for (const quest of quests) {
    const questId = id("qst", fixture.key, quest.key);
    const groups: Array<{ suffix: string; requireCount: number; label: string | null; members: string[] }> = [];

    if (quest.requires?.length) {
      // AND: every listed quest is required.
      groups.push({ suffix: "all", requireCount: quest.requires.length, label: null, members: quest.requires });
    }
    if (quest.requiresAnyOf?.length) {
      // OR, or k-of-n when requiresCount is given.
      groups.push({
        suffix: "any",
        requireCount: quest.requiresCount ?? 1,
        label: quest.requiresLabel ?? null,
        members: quest.requiresAnyOf,
      });
    }

    for (const group of groups) {
      const groupId = id("grp", fixture.key, quest.key, group.suffix);
      await db.prereqGroup.create({
        data: {
          id: groupId,
          questId,
          requireCount: group.requireCount,
          label: group.label,
          edges: {
            create: group.members.map((memberKey) => ({
              id: id("edg", fixture.key, quest.key, group.suffix, memberKey),
              requiresQuestId: id("qst", fixture.key, memberKey),
            })),
          },
        },
      });
    }
  }

  console.log(
    `seed: ${fixture.title} — ${fixture.regions.length} regions, ${quests.length} quests, ${fixture.skills.length} skills, demo account ${DEMO_EMAIL}`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
