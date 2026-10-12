import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { questXp } from "@/domain/quests/rubric";
import { db, resetDatabase } from "./helpers";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const runSeed = () => execSync("npm run db:seed", { cwd: repoRoot, stdio: "pipe" });

/**
 * The seed is fixture data, and it must be deterministic: running it twice
 * updates in place rather than duplicating the campaign graph.
 */
describe("fixture seed", () => {
  beforeAll(async () => {
    await resetDatabase();
    runSeed();
  });

  afterAll(async () => {
    await resetDatabase();
    await db.$disconnect();
  });

  it("seeds the campaign graph from an empty database", async () => {
    expect(await db.campaign.count({ where: { status: "ACTIVE" } })).toBe(1);
    expect(await db.region.count()).toBe(3);
    expect(await db.questChain.count()).toBe(4);
    expect(await db.quest.count()).toBe(12);
    expect(await db.skill.count()).toBe(5);
    expect(await db.skillPrereqEdge.count()).toBe(4);
    expect(await db.trophy.count()).toBe(2);
  });

  it("seeds a demo account with a hashed password and one character", async () => {
    const user = await db.user.findUniqueOrThrow({
      where: { email: "demo@questcraft.dev" },
      select: { passwordHash: true, character: { select: { name: true } } },
    });
    expect(user.passwordHash?.startsWith("$2")).toBe(true);
    expect(user.character?.name).toBe("Nin");
  });

  it("is repeatable: a second run changes no counts and no ids", async () => {
    const before = await db.quest.findMany({ select: { id: true, key: true }, orderBy: { id: "asc" } });
    runSeed();
    const after = await db.quest.findMany({ select: { id: true, key: true }, orderBy: { id: "asc" } });

    expect(after).toEqual(before);
    expect(await db.campaign.count()).toBe(1);
    expect(await db.prereqGroup.count({})).toBeGreaterThan(0);
  });

  it("exercises boss quests and every prerequisite group shape", async () => {
    expect(await db.quest.count({ where: { kind: "BOSS" } })).toBe(3);

    const groups = await db.prereqGroup.findMany({
      select: { requireCount: true, label: true, edges: { select: { id: true } } },
    });
    const and = groups.filter((group) => group.requireCount > 1 && group.requireCount === group.edges.length);
    const or = groups.filter((group) => group.requireCount === 1 && group.edges.length > 1);
    const kOfN = groups.filter((group) => group.requireCount > 1 && group.requireCount < group.edges.length);

    expect(and.length).toBeGreaterThan(0);
    expect(or.length).toBeGreaterThan(0);
    expect(kOfN.length).toBeGreaterThan(0);
    expect(kOfN.some((group) => group.label !== null)).toBe(true);
  });

  it("assigns XP from the domain rubric, never from the fixture", async () => {
    const quests = await db.quest.findMany({ select: { difficulty: true, xpReward: true } });
    for (const quest of quests) {
      expect(quest.xpReward, quest.difficulty).toBe(questXp(quest.difficulty));
    }
  });

  it("stores topological ranks that respect every prerequisite edge", async () => {
    const edges = await db.questPrereqEdge.findMany({
      where: { requiresQuestId: { not: null } },
      select: {
        requiresQuest: { select: { key: true, topoRank: true } },
        group: { select: { quest: { select: { key: true, topoRank: true } } } },
      },
    });

    expect(edges.length).toBeGreaterThan(0);
    for (const edge of edges) {
      const from = edge.requiresQuest!;
      const to = edge.group.quest;
      expect(from.topoRank, `${from.key} -> ${to.key}`).toBeLessThan(to.topoRank);
    }
  });

  it("stores unique layout coordinates for the quest graph", async () => {
    const quests = await db.quest.findMany({ select: { gridX: true, gridY: true } });
    const coordinates = new Set(quests.map((quest) => `${quest.gridX},${quest.gridY}`));
    expect(coordinates.size).toBe(quests.length);
  });

  it("links quests to the skills they train", async () => {
    expect(await db.questSkill.count()).toBeGreaterThanOrEqual(12);
    const orphans = await db.quest.count({ where: { skills: { none: {} } } });
    expect(orphans).toBe(0);
  });
});
