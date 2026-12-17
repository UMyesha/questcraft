import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { CUMULATIVE_XP } from "@/domain/xp/curve";
import {
  CAMPAIGN_COMPLETION_BONUS,
  CHAIN_COMPLETION_BONUS,
  REGION_COMPLETION_BONUS,
  XP_BY_DIFFICULTY,
} from "@/domain/quests/rubric";
import { auditCharacter } from "@/server/services/auditService";
import {
  abandonQuest,
  acceptQuest,
  completeQuest,
  trackQuest,
} from "@/server/services/questService";
import { buildWorldSnapshot } from "@/server/snapshot";
import {
  createCharacter,
  createQuestLoopCampaign,
  createUser,
  db,
  expectErr,
  expectEveryLedgerConsistent,
  expectLedgerConsistent,
  expectOk,
  resetDatabase,
  type QuestLoopCampaign,
} from "./helpers";

/**
 * The quest loop against a real PostgreSQL.
 *
 * Prisma is never mocked here: the whole point is to prove the behaviour of the
 * database — the Serializable transaction, the unique constraint that carries
 * idempotency, the CHECK constraints, and the projections written beside the
 * ledger. Every scenario ends with a reconciliation audit.
 */

let userId: string;
let characterId: string;
let world: QuestLoopCampaign;

beforeEach(async () => {
  await resetDatabase();
  const user = await createUser();
  userId = user.id;
  const character = await createCharacter(userId);
  characterId = character.id;
  world = await createQuestLoopCampaign(characterId);
});

// The invariant that makes the ledger worth having, asserted after every test.
afterEach(async () => {
  await expectEveryLedgerConsistent();
});

afterAll(async () => {
  await db.$disconnect();
});

const quest = (questId: string) => ({ questId });
const criteria = async (questId: string): Promise<string[]> => {
  const row = await db.quest.findUniqueOrThrow({
    where: { id: questId },
    select: { acceptanceCriteria: true },
  });
  return row.acceptanceCriteria;
};

/** Accepts and completes a quest the way a player would. */
async function clear(questId: string) {
  await expectOk(await acceptQuest(userId, quest(questId)));
  return await expectOk(await completeQuest(userId, { questId, criteriaChecked: await criteria(questId) }));
}

describe("accept", () => {
  it("creates the progress row and tracks the quest", async () => {
    const patch = await expectOk(await acceptQuest(userId, quest(world.questIds.root)));

    expect(patch.quests).toEqual([
      { questId: world.questIds.root, progress: "IN_PROGRESS", availability: { kind: "AVAILABLE" } },
    ]);
    expect(patch.trackedQuestId).toBe(world.questIds.root);
    expect(patch.xp).toEqual({ gained: 0, total: 0 });
    expect(patch.idempotent).toBe(false);

    const row = await db.questProgress.findFirstOrThrow({
      where: { characterId, questId: world.questIds.root },
    });
    expect(row.status).toBe("IN_PROGRESS");
    expect(row.completedAt).toBeNull();
    expect(row.abandonedAt).toBeNull();
  });

  it("awards nothing — accepting is not progression", async () => {
    await acceptQuest(userId, quest(world.questIds.root));
    expect(await db.xpEntry.count({ where: { characterId } })).toBe(0);
  });

  it("is an idempotent no-op when the quest is already in progress", async () => {
    await acceptQuest(userId, quest(world.questIds.root));
    const again = await expectOk(await acceptQuest(userId, quest(world.questIds.root)));

    expect(again.idempotent).toBe(true);
    expect(await db.questProgress.count({ where: { characterId } })).toBe(1);
  });

  it("refuses a sealed quest", async () => {
    expect(await expectErr(acceptQuest(userId, quest(world.questIds.second)))).toBe("E_LOCKED");
    expect(await db.questProgress.count({ where: { characterId } })).toBe(0);
  });

  it("refuses a quest that is not in the character's campaign", async () => {
    const other = await createUser();
    const otherCharacter = await createCharacter(other.id);
    const otherWorld = await createQuestLoopCampaign(otherCharacter.id);

    // Indistinguishable from "no such quest": an id alone grants nothing.
    expect(await expectErr(acceptQuest(userId, quest(otherWorld.questIds.root)))).toBe(
      "E_QUEST_NOT_FOUND",
    );
  });

  it("refuses a caller with no character", async () => {
    const stranger = await createUser();
    expect(await expectErr(acceptQuest(stranger.id, quest(world.questIds.root)))).toBe(
      "E_NO_CHARACTER",
    );
  });
});

describe("abandon and resume", () => {
  it("abandons an accepted quest and clears the tracked selection", async () => {
    await acceptQuest(userId, quest(world.questIds.root));
    const patch = await expectOk(await abandonQuest(userId, quest(world.questIds.root)));

    expect(patch.quests[0]).toMatchObject({ questId: world.questIds.root, progress: "ABANDONED" });
    expect(patch.trackedQuestId).toBeNull();

    const row = await db.questProgress.findFirstOrThrow({ where: { characterId } });
    expect(row.status).toBe("ABANDONED");
    // The CHECK constraint ties the timestamp to the status.
    expect(row.abandonedAt).not.toBeNull();
    expect(await db.xpEntry.count({ where: { characterId } })).toBe(0);
  });

  it("refuses to abandon a quest that was never accepted", async () => {
    expect(await expectErr(abandonQuest(userId, quest(world.questIds.root)))).toBe("E_NOT_STARTED");
  });

  it("resumes an abandoned quest, reusing the same row", async () => {
    await acceptQuest(userId, quest(world.questIds.root));
    const before = await db.questProgress.findFirstOrThrow({ where: { characterId } });
    await abandonQuest(userId, quest(world.questIds.root));

    const patch = await expectOk(await acceptQuest(userId, quest(world.questIds.root)));
    expect(patch.quests[0]).toMatchObject({ progress: "IN_PROGRESS" });

    const after = await db.questProgress.findFirstOrThrow({ where: { characterId } });
    expect(after.id).toBe(before.id);
    expect(after.abandonedAt).toBeNull();
    // Reusing the row means the completion keys stay the same, so a quest that
    // was abandoned and resumed cannot be used to farm a second award.
    expect(after.version).toBeGreaterThan(before.version);
  });

  it("refuses to turn in an abandoned quest", async () => {
    await acceptQuest(userId, quest(world.questIds.root));
    await abandonQuest(userId, quest(world.questIds.root));

    expect(
      await expectErr(
        completeQuest(userId, {
          questId: world.questIds.root,
          criteriaChecked: await criteria(world.questIds.root),
        }),
      ),
    ).toBe("E_NOT_ACCEPTED");
  });
});

describe("track", () => {
  it("moves the HUD selection to another accepted quest", async () => {
    await clear(world.questIds.root);
    await acceptQuest(userId, quest(world.questIds.second));

    const patch = await expectOk(await trackQuest(userId, { questId: world.questIds.second }));
    expect(patch.trackedQuestId).toBe(world.questIds.second);

    const character = await db.character.findUniqueOrThrow({ where: { id: characterId } });
    expect(character.trackedQuestId).toBe(world.questIds.second);
  });

  it("clears the selection on null", async () => {
    await acceptQuest(userId, quest(world.questIds.root));
    const patch = await expectOk(await trackQuest(userId, { questId: null }));
    expect(patch.trackedQuestId).toBeNull();
  });

  it("refuses to track a quest that has not been accepted", async () => {
    expect(await expectErr(trackQuest(userId, { questId: world.questIds.root }))).toBe(
      "E_NOT_ACCEPTED",
    );
  });

  it("refuses to track a quest from another character's campaign", async () => {
    const other = await createUser();
    const otherCharacter = await createCharacter(other.id);
    const otherWorld = await createQuestLoopCampaign(otherCharacter.id);

    expect(await expectErr(trackQuest(userId, { questId: otherWorld.questIds.root }))).toBe(
      "E_QUEST_NOT_FOUND",
    );
  });
});

describe("complete", () => {
  it("writes the ledger, the projections and the patch together", async () => {
    await acceptQuest(userId, quest(world.questIds.root));
    const patch = await expectOk(
      await completeQuest(userId, {
        questId: world.questIds.root,
        criteriaChecked: await criteria(world.questIds.root),
      }),
    );

    // The rubric decided 60, not the caller.
    expect(patch.xp).toEqual({ gained: XP_BY_DIFFICULTY.EASY, total: XP_BY_DIFFICULTY.EASY });
    expect(patch.level).toEqual({ before: 1, after: 1 });
    expect(patch.idempotent).toBe(false);
    expect(patch.campaignCompleted).toBe(false);
    // Turning in the tracked quest clears the selection.
    expect(patch.trackedQuestId).toBeNull();

    const entries = await db.xpEntry.findMany({
      where: { characterId },
      orderBy: { idempotencyKey: "asc" },
    });
    expect(entries).toHaveLength(3);
    expect(entries.filter((entry) => entry.target === "CHARACTER")).toHaveLength(1);
    expect(entries.filter((entry) => entry.target === "SKILL")).toHaveLength(2);
    for (const entry of entries) expect(entry.reason).toBe("QUEST_COMPLETED");

    const character = await db.character.findUniqueOrThrow({ where: { id: characterId } });
    expect(character.totalXp).toBe(60);
    expect(character.level).toBe(1);

    await expectLedgerConsistent(characterId);
  });

  it("splits skill XP and keeps each total independently auditable", async () => {
    await clear(world.questIds.root);

    const mastery = await db.skillMastery.findMany({ where: { characterId } });
    expect(mastery).toHaveLength(2);
    expect(mastery.map((row) => row.xp).sort()).toEqual([30, 30]);

    // Character XP is its own ledger rows, so SUM(CHARACTER) is checkable on
    // its own rather than inferred from the skill rows.
    const audit = await auditCharacter(characterId);
    expect(audit.character.ledgerXp).toBe(60);
    expect(audit.skills.map((skill) => skill.ledgerXp).sort()).toEqual([30, 30]);
    expect(audit.consistent).toBe(true);
  });

  it("records a BOSS turn-in with its own reason", async () => {
    await clear(world.questIds.root);
    await clear(world.questIds.second);
    await clear(world.questIds.bossA);

    const reasons = await db.xpEntry.findMany({
      where: { characterId, sourceId: world.questIds.bossA },
      select: { reason: true },
    });
    expect(reasons.every((row) => row.reason === "BOSS_DEFEATED")).toBe(true);
  });

  it("refuses a turn-in whose criteria are not all attested, writing nothing", async () => {
    await acceptQuest(userId, quest(world.questIds.root));
    const all = await criteria(world.questIds.root);

    expect(
      await expectErr(
        completeQuest(userId, { questId: world.questIds.root, criteriaChecked: [all[0] as string] }),
      ),
    ).toBe("E_CRITERIA_INCOMPLETE");

    expect(await db.xpEntry.count({ where: { characterId } })).toBe(0);
    const row = await db.questProgress.findFirstOrThrow({ where: { characterId } });
    expect(row.status).toBe("IN_PROGRESS");
  });

  it("ignores criteria the quest never asked for", async () => {
    await acceptQuest(userId, quest(world.questIds.root));
    const all = await criteria(world.questIds.root);
    await expectOk(
      await completeQuest(userId, {
        questId: world.questIds.root,
        criteriaChecked: [...all, "something I made up"],
      }),
    );
    const row = await db.questProgress.findFirstOrThrow({ where: { characterId } });
    expect(row.status).toBe("COMPLETED");
  });

  it("refuses a turn-in before the quest was accepted", async () => {
    expect(
      await expectErr(
        completeQuest(userId, {
          questId: world.questIds.root,
          criteriaChecked: await criteria(world.questIds.root),
        }),
      ),
    ).toBe("E_NOT_STARTED");
    expect(await db.xpEntry.count({ where: { characterId } })).toBe(0);
  });

  it("re-checks availability inside the transaction and refuses a locked quest", async () => {
    // An IN_PROGRESS row for a quest whose prerequisite is NOT satisfied — the
    // state the client cannot reach but a graph edit or a stale tab could.
    await db.questProgress.create({
      data: { characterId, questId: world.questIds.second, status: "IN_PROGRESS" },
    });

    expect(
      await expectErr(
        completeQuest(userId, {
          questId: world.questIds.second,
          criteriaChecked: await criteria(world.questIds.second),
        }),
      ),
    ).toBe("E_LOCKED");

    // Zero ledger rows: the refusal happened before any write.
    expect(await db.xpEntry.count({ where: { characterId } })).toBe(0);
    const row = await db.questProgress.findFirstOrThrow({ where: { characterId } });
    expect(row.status).toBe("IN_PROGRESS");
  });

  it("refuses every other mutation on a cleared quest", async () => {
    await clear(world.questIds.root);

    expect(await expectErr(acceptQuest(userId, quest(world.questIds.root)))).toBe("E_TERMINAL");
    expect(await expectErr(abandonQuest(userId, quest(world.questIds.root)))).toBe("E_TERMINAL");
  });

  it("opens the next quest and reports it in the patch", async () => {
    await acceptQuest(userId, quest(world.questIds.root));
    const patch = await expectOk(
      await completeQuest(userId, {
        questId: world.questIds.root,
        criteriaChecked: await criteria(world.questIds.root),
      }),
    );

    const opened = patch.quests.find((entry) => entry.questId === world.questIds.second);
    expect(opened).toEqual({
      questId: world.questIds.second,
      progress: null,
      availability: { kind: "AVAILABLE" },
    });
    // bossA is still two steps away and must not appear as newly available.
    expect(patch.quests.some((entry) => entry.questId === world.questIds.bossA)).toBe(false);
  });

  it("crosses a level boundary using the domain curve", async () => {
    await clear(world.questIds.root);
    await acceptQuest(userId, quest(world.questIds.second));
    const patch = await expectOk(
      await completeQuest(userId, {
        questId: world.questIds.second,
        criteriaChecked: await criteria(world.questIds.second),
      }),
    );

    expect(patch.xp.total).toBe(XP_BY_DIFFICULTY.EASY + XP_BY_DIFFICULTY.HARD);
    expect(patch.xp.total).toBeGreaterThanOrEqual(CUMULATIVE_XP[2] as number);
    expect(patch.level).toEqual({ before: 1, after: 2 });

    const character = await db.character.findUniqueOrThrow({ where: { id: characterId } });
    expect(character.level).toBe(2);
  });

  it("crosses a mastery rank and says so in the patch", async () => {
    await clear(world.questIds.root);
    await clear(world.questIds.second);

    // focus now holds 30 + 250 = 280, one award short of APPRENTICE.
    const before = await db.skillMastery.findFirstOrThrow({
      where: { characterId, skillId: world.skillIds.focus },
    });
    expect(before.rank).toBe("NOVICE");

    await acceptQuest(userId, quest(world.questIds.bossA));
    const patch = await expectOk(
      await completeQuest(userId, {
        questId: world.questIds.bossA,
        criteriaChecked: await criteria(world.questIds.bossA),
      }),
    );

    const focus = patch.mastery.find((entry) => entry.skillId === world.skillIds.focus);
    expect(focus).toMatchObject({ rank: "APPRENTICE", rankChanged: true, xp: 880 });

    const after = await db.skillMastery.findFirstOrThrow({
      where: { characterId, skillId: world.skillIds.focus },
    });
    expect(after.rank).toBe("APPRENTICE");
  });

  it("reports no rank change when the award does not cross a threshold", async () => {
    await acceptQuest(userId, quest(world.questIds.root));
    const patch = await expectOk(
      await completeQuest(userId, {
        questId: world.questIds.root,
        criteriaChecked: await criteria(world.questIds.root),
      }),
    );
    expect(patch.mastery.every((entry) => entry.rankChanged === false)).toBe(true);
  });
});

describe("chain, region and campaign bonuses", () => {
  it("awards the chain and region bonuses on the quest that finishes them", async () => {
    await clear(world.questIds.root);
    await clear(world.questIds.second);
    // The side road is part of Region I, so the region is not cleared until it
    // is walked — the chain and the region are independent conditions.
    await clear(world.questIds.side);
    await acceptQuest(userId, quest(world.questIds.bossA));
    const patch = await expectOk(
      await completeQuest(userId, {
        questId: world.questIds.bossA,
        criteriaChecked: await criteria(world.questIds.bossA),
      }),
    );

    expect(patch.xp.gained).toBe(
      XP_BY_DIFFICULTY.BOSS + CHAIN_COMPLETION_BONUS + REGION_COMPLETION_BONUS,
    );

    const bonuses = await db.xpEntry.findMany({
      where: { characterId, reason: { in: ["CHAIN_COMPLETED", "REGION_CLEARED"] } },
      select: { reason: true, idempotencyKey: true, amount: true },
    });
    // Three in all: the side road's chain closed earlier, then this quest
    // closed the opening chain and the region together.
    expect(bonuses.map((row) => row.idempotencyKey).sort()).toEqual(
      [
        `chain:${world.chainIds.opening}`,
        `chain:${world.chainIds.sideRoad}`,
        `region:${world.regionIds.first}`,
      ].sort(),
    );
    // Each bonus exists exactly once, keyed on the group it belongs to.
    expect(new Set(bonuses.map((row) => row.idempotencyKey)).size).toBe(bonuses.length);
  });

  it("unlocks the next region and reports it, without any Phase 7 presentation", async () => {
    await clear(world.questIds.root);
    await clear(world.questIds.second);
    await clear(world.questIds.side);
    await acceptQuest(userId, quest(world.questIds.bossA));
    const patch = await expectOk(
      await completeQuest(userId, {
        questId: world.questIds.bossA,
        criteriaChecked: await criteria(world.questIds.bossA),
      }),
    );

    expect(patch.regionsUnlocked).toEqual([world.regionIds.second]);
  });

  it("reports a newly trained skill as unlocked", async () => {
    // `flow` is tier 1, so it is sealed until the character trains it.
    const before = await buildWorldSnapshot(userId);
    expect(before?.unlockedSkillIds).not.toContain(world.skillIds.flow);

    await acceptQuest(userId, quest(world.questIds.root));
    const patch = await expectOk(
      await completeQuest(userId, {
        questId: world.questIds.root,
        criteriaChecked: await criteria(world.questIds.root),
      }),
    );
    expect(patch.skillsUnlocked).toEqual([world.skillIds.flow]);
  });

  it("clears the campaign on the final boss, exactly once", async () => {
    await clear(world.questIds.root);
    await clear(world.questIds.second);
    await clear(world.questIds.bossA);
    await acceptQuest(userId, quest(world.questIds.bossB));
    const patch = await expectOk(
      await completeQuest(userId, {
        questId: world.questIds.bossB,
        criteriaChecked: await criteria(world.questIds.bossB),
      }),
    );

    expect(patch.campaignCompleted).toBe(true);
    expect(patch.xp.gained).toBe(
      XP_BY_DIFFICULTY.BOSS +
        CHAIN_COMPLETION_BONUS +
        REGION_COMPLETION_BONUS +
        CAMPAIGN_COMPLETION_BONUS,
    );
    // Nothing is tracked in a finished campaign.
    expect(patch.trackedQuestId).toBeNull();

    const campaign = await db.campaign.findUniqueOrThrow({ where: { id: world.campaignId } });
    expect(campaign.status).toBe("COMPLETED");

    const cleared = await db.xpEntry.findMany({
      where: { characterId, reason: "CAMPAIGN_CLEARED" },
    });
    expect(cleared).toHaveLength(1);
    expect(cleared[0]?.idempotencyKey).toBe(`campaign:${world.campaignId}`);
  });

  it("leaves the campaign ACTIVE until the last boss falls", async () => {
    await clear(world.questIds.root);
    await clear(world.questIds.second);
    await clear(world.questIds.bossA);

    const campaign = await db.campaign.findUniqueOrThrow({ where: { id: world.campaignId } });
    expect(campaign.status).toBe("ACTIVE");
    expect(await db.xpEntry.count({ where: { characterId, reason: "CAMPAIGN_CLEARED" } })).toBe(0);
  });

  it("frees the character to begin another campaign once this one is cleared", async () => {
    await clear(world.questIds.root);
    await clear(world.questIds.second);
    await clear(world.questIds.bossA);
    await clear(world.questIds.bossB);

    // INV-CAMPAIGN-3: the completed row no longer matches the partial unique
    // index, so a new ACTIVE campaign is now insertable.
    await expect(createQuestLoopCampaign(characterId)).resolves.toBeDefined();
  });

  it("refuses every mutation once the campaign is closed", async () => {
    await clear(world.questIds.root);
    await clear(world.questIds.second);
    await clear(world.questIds.bossA);
    await clear(world.questIds.bossB);

    const snapshot = await buildWorldSnapshot(userId);
    expect(snapshot?.campaign?.status).toBe("COMPLETED");
    // The world is still visible, but nothing in it is actionable.
    expect(snapshot?.quests.every((entry) => !entry.canStart && !entry.canComplete)).toBe(true);
  });
});

describe("the snapshot after a mutation", () => {
  it("matches what the patch said, with no client re-derivation", async () => {
    await acceptQuest(userId, quest(world.questIds.root));
    const patch = await expectOk(
      await completeQuest(userId, {
        questId: world.questIds.root,
        criteriaChecked: await criteria(world.questIds.root),
      }),
    );
    const snapshot = await buildWorldSnapshot(userId);

    expect(snapshot?.character.totalXp).toBe(patch.xp.total);
    expect(snapshot?.character.level).toBe(patch.level.after);
    expect(snapshot?.character.trackedQuestId).toBeNull();

    const second = snapshot?.quests.find((entry) => entry.questId === world.questIds.second);
    expect(second?.displayState).toBe("READY");
    // The affordances come from the engine, in the snapshot.
    expect(second?.canStart).toBe(true);
    expect(second?.canComplete).toBe(false);

    const root = snapshot?.quests.find((entry) => entry.questId === world.questIds.root);
    expect(root?.displayState).toBe("CLEARED");
    expect(root?.canStart).toBe(false);
    expect(root?.canAbandon).toBe(false);
  });

  it("carries the acceptance criteria so the checklist needs no second request", async () => {
    const snapshot = await buildWorldSnapshot(userId);
    const root = snapshot?.quests.find((entry) => entry.questId === world.questIds.root);
    expect(root?.acceptanceCriteria).toEqual(["read the rite", "write it down"]);
  });

  it("never carries a password hash or any server-only field", async () => {
    await clear(world.questIds.root);
    const snapshot = await buildWorldSnapshot(userId);
    expect(JSON.stringify(snapshot)).not.toMatch(/passwordHash|\$2[aby]\$|idempotencyKey/);
  });
});

describe("the reconciliation audit", () => {
  it("agrees with the service after a real completion", async () => {
    await clear(world.questIds.root);

    const audit = await auditCharacter(characterId);
    expect(audit.consistent).toBe(true);
    // The audit re-sums the ledger in the database, independently of the
    // arithmetic the completion transaction used to write the projections.
    expect(audit.character.ledgerXp).toBe(audit.character.storedXp);
    expect(audit.character.expectedLevel).toBe(audit.character.storedLevel);
  });

  it("detects a character projection that no longer matches the ledger", async () => {
    await clear(world.questIds.root);

    // Corrupt the projection behind the service's back, exactly as a bug in a
    // future write path would. The ledger is untouched and remains the truth.
    await db.character.update({ where: { id: characterId }, data: { totalXp: 99_999, level: 40 } });

    const audit = await auditCharacter(characterId);
    expect(audit.consistent).toBe(false);
    expect(audit.character).toMatchObject({ ledgerXp: 60, storedXp: 99_999, xpMatches: false });
    expect(audit.drift.join("\n")).toContain("character XP: ledger 60 vs stored 99999");
    expect(audit.drift.join("\n")).toContain("character level");

    // And it reports rather than repairs: the bad row is still bad afterwards.
    const row = await db.character.findUniqueOrThrow({ where: { id: characterId } });
    expect(row.totalXp).toBe(99_999);

    // Put it back so the afterEach gate reflects the service, not this test.
    await db.character.update({ where: { id: characterId }, data: { totalXp: 60, level: 1 } });
  });

  it("detects a mastery row that no longer matches its skill ledger", async () => {
    await clear(world.questIds.root);

    await db.skillMastery.updateMany({
      where: { characterId, skillId: world.skillIds.focus },
      data: { xp: 5_000, rank: "MASTER" },
    });

    const audit = await auditCharacter(characterId);
    expect(audit.consistent).toBe(false);
    const focus = audit.skills.find((skill) => skill.skillId === world.skillIds.focus);
    expect(focus).toMatchObject({ ledgerXp: 30, storedXp: 5_000, xpMatches: false, rankMatches: false });
    expect(audit.drift.join("\n")).toContain("rank: expected NOVICE vs stored MASTER");

    await db.skillMastery.updateMany({
      where: { characterId, skillId: world.skillIds.focus },
      data: { xp: 30, rank: "NOVICE" },
    });
  });
});

describe("authorization", () => {
  it("refuses every mutation against another user's quest", async () => {
    const other = await createUser();
    const otherCharacter = await createCharacter(other.id);
    const otherWorld = await createQuestLoopCampaign(otherCharacter.id);
    await acceptQuest(other.id, quest(otherWorld.questIds.root));

    for (const call of [
      () => acceptQuest(userId, quest(otherWorld.questIds.root)),
      () => abandonQuest(userId, quest(otherWorld.questIds.root)),
      () => trackQuest(userId, { questId: otherWorld.questIds.root }),
      () =>
        completeQuest(userId, {
          questId: otherWorld.questIds.root,
          criteriaChecked: ["read the rite", "write it down"],
        }),
    ]) {
      expect(await expectErr(call())).toBe("E_QUEST_NOT_FOUND");
    }

    // And nothing of theirs moved.
    const row = await db.questProgress.findFirstOrThrow({
      where: { characterId: otherCharacter.id },
    });
    expect(row.status).toBe("IN_PROGRESS");
    expect(await db.xpEntry.count({ where: { characterId: otherCharacter.id } })).toBe(0);
  });
});

describe("input validation", () => {
  it("rejects a malformed request before touching the database", async () => {
    expect(await expectErr(acceptQuest(userId, { questId: "" }))).toBe("E_INVALID_INPUT");
    expect(await expectErr(completeQuest(userId, { questId: 7 }))).toBe("E_INVALID_INPUT");
    expect(await expectErr(trackQuest(userId, {}))).toBe("E_INVALID_INPUT");
  });

  it("has nowhere for a client to send XP, a level, a rank or a key", async () => {
    await acceptQuest(userId, quest(world.questIds.root));
    const patch = await expectOk(
      await completeQuest(userId, {
        questId: world.questIds.root,
        criteriaChecked: await criteria(world.questIds.root),
        // Every one of these is ignored: the schema strips what it does not name.
        xp: 999_999,
        level: 50,
        rank: "MASTER",
        idempotencyKey: "mine",
        totalXp: 1,
      } as never),
    );

    expect(patch.xp.total).toBe(XP_BY_DIFFICULTY.EASY);
    expect(patch.level.after).toBe(1);
    const keys = await db.xpEntry.findMany({ where: { characterId }, select: { idempotencyKey: true } });
    expect(keys.every((row) => row.idempotencyKey.startsWith("qc:"))).toBe(true);
  });
});

/*
 * The compensating control for GHSA-mrhx-c7xc-m3w5 (zod 3, no patched 3.x):
 * an oversized `criteriaChecked` is refused by its length before zod or the
 * database sees it. docs/SECURITY.md.
 */
describe("criteriaChecked size bound", () => {
  async function progressOf(questId: string) {
    return db.questProgress.findFirstOrThrow({
      where: { characterId, questId },
      select: { status: true, version: true, criteriaChecked: true },
    });
  }

  it("turns a quest in with exactly 20 criteria, the contract's maximum", async () => {
    const questId = world.questIds.root;
    await expectOk(await acceptQuest(userId, quest(questId)));
    const required = await criteria(questId);
    const padded = [...required, ...Array.from({ length: 20 - required.length }, (_, index) => `also attested ${index}`)];
    expect(padded).toHaveLength(20);

    const patch = await expectOk(await completeQuest(userId, { questId, criteriaChecked: padded }));
    expect(patch.xp.total).toBe(XP_BY_DIFFICULTY.EASY);
    expect((await progressOf(questId)).status).toBe("COMPLETED");
  });

  it("refuses 21 criteria with E_INVALID_INPUT and changes nothing", async () => {
    const questId = world.questIds.root;
    await expectOk(await acceptQuest(userId, quest(questId)));
    const before = await progressOf(questId);
    const required = await criteria(questId);
    const tooMany = [...required, ...Array.from({ length: 21 - required.length }, (_, index) => `also attested ${index}`)];

    expect(await expectErr(completeQuest(userId, { questId, criteriaChecked: tooMany }))).toBe("E_INVALID_INPUT");
    expect(await progressOf(questId)).toEqual(before);
    expect(await db.xpEntry.count({ where: { characterId } })).toBe(0);
  });

  it("refuses 100,000 criteria without iterating them, and changes nothing", async () => {
    const questId = world.questIds.root;
    await expectOk(await acceptQuest(userId, quest(questId)));
    const before = await progressOf(questId);

    let reads = 0;
    const huge = new Proxy(new Array<string>(100_000).fill("read the rite"), {
      get(target, property, receiver) {
        if (typeof property === "string" && /^\d+$/.test(property)) reads += 1;
        return Reflect.get(target, property, receiver) as unknown;
      },
    });

    expect(await expectErr(completeQuest(userId, { questId, criteriaChecked: huge }))).toBe("E_INVALID_INPUT");
    expect(reads).toBe(0);
    expect(await progressOf(questId)).toEqual(before);
    expect(await db.xpEntry.count({ where: { characterId } })).toBe(0);
  });
});
