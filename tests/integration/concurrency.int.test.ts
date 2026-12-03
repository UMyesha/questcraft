import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { XP_BY_DIFFICULTY } from "@/domain/quests/rubric";
import { RetryExhaustedError } from "@/server/retry";
import { acceptQuest, completeQuest } from "@/server/services/questService";
import { runSerializable } from "@/server/tx";
import {
  createCharacter,
  createQuestLoopCampaign,
  createUser,
  db,
  expectEveryLedgerConsistent,
  expectLedgerConsistent,
  expectOk,
  resetDatabase,
  type QuestLoopCampaign,
} from "./helpers";

/**
 * Correctness under retries, duplicate submissions and concurrent requests.
 *
 * These are the tests the whole design exists for. Mocking Prisma would make
 * every one of them vacuous: what is being proved is that PostgreSQL's unique
 * constraint and Serializable isolation hold, not that our code calls them.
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

afterEach(async () => {
  await expectEveryLedgerConsistent();
});

afterAll(async () => {
  await db.$disconnect();
});

const ROOT_CRITERIA = ["read the rite", "write it down"];
const completeRoot = () =>
  completeQuest(userId, { questId: world.questIds.root, criteriaChecked: ROOT_CRITERIA });

/** Releases only once every party has arrived, forcing a real interleaving. */
function barrier(parties: number): () => Promise<void> {
  let arrived = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return async () => {
    arrived += 1;
    if (arrived >= parties) release();
    await gate;
  };
}

describe("duplicate submission", () => {
  it("awards exactly once when the same completion is sent twice in a row", async () => {
    await expectOk(acceptQuest(userId, { questId: world.questIds.root }));

    const first = await expectOk(completeRoot());
    const second = await expectOk(completeRoot());

    expect(first.idempotent).toBe(false);
    expect(first.xp.gained).toBe(XP_BY_DIFFICULTY.EASY);

    // The replay states the truth and asks for no celebration.
    expect(second.idempotent).toBe(true);
    expect(second.xp.gained).toBe(0);
    expect(second.xp.total).toBe(first.xp.total);

    expect(await db.xpEntry.count({ where: { characterId } })).toBe(3);
    const character = await db.character.findUniqueOrThrow({ where: { id: characterId } });
    expect(character.totalXp).toBe(XP_BY_DIFFICULTY.EASY);
    await expectLedgerConsistent(characterId);
  });

  it("awards exactly once when two identical completions race", async () => {
    await expectOk(acceptQuest(userId, { questId: world.questIds.root }));

    const results = await Promise.all([completeRoot(), completeRoot()]);

    // Both calls must resolve to the same world; neither may award twice.
    for (const result of results) expect(result.ok).toBe(true);
    const patches = results.map((result) => (result.ok ? result.value : null));
    const awarded = patches.filter((patch) => patch && patch.xp.gained > 0);
    expect(awarded).toHaveLength(1);
    for (const patch of patches) expect(patch?.xp.total).toBe(XP_BY_DIFFICULTY.EASY);

    // The database is the arbiter: three rows, not six.
    expect(await db.xpEntry.count({ where: { characterId } })).toBe(3);
    const keys = await db.xpEntry.findMany({ where: { characterId }, select: { idempotencyKey: true } });
    expect(new Set(keys.map((row) => row.idempotencyKey)).size).toBe(3);
    await expectLedgerConsistent(characterId);
  });

  it("awards exactly once under a burst of five", async () => {
    await expectOk(acceptQuest(userId, { questId: world.questIds.root }));

    const results = await Promise.allSettled([
      completeRoot(),
      completeRoot(),
      completeRoot(),
      completeRoot(),
      completeRoot(),
    ]);
    expect(results.every((result) => result.status === "fulfilled")).toBe(true);

    expect(await db.xpEntry.count({ where: { characterId } })).toBe(3);
    const character = await db.character.findUniqueOrThrow({ where: { id: characterId } });
    expect(character.totalXp).toBe(XP_BY_DIFFICULTY.EASY);
    await expectLedgerConsistent(characterId);
  });

  it("creates one progress row when two accepts race", async () => {
    const results = await Promise.all([
      acceptQuest(userId, { questId: world.questIds.root }),
      acceptQuest(userId, { questId: world.questIds.root }),
    ]);
    for (const result of results) expect(result.ok).toBe(true);
    expect(await db.questProgress.count({ where: { characterId } })).toBe(1);
  });
});

describe("concurrent completion of different quests", () => {
  /** Clears `root`, which opens both `second` and `side`, and accepts both. */
  async function openTheFork(): Promise<void> {
    await expectOk(acceptQuest(userId, { questId: world.questIds.root }));
    await expectOk(completeRoot());
    await expectOk(acceptQuest(userId, { questId: world.questIds.second }));
    await expectOk(acceptQuest(userId, { questId: world.questIds.side }));
  }

  const raceTheFork = () =>
    Promise.all([
      completeQuest(userId, { questId: world.questIds.second, criteriaChecked: ["do the work"] }),
      completeQuest(userId, { questId: world.questIds.side, criteriaChecked: ["wander"] }),
    ]);

  it("lets both succeed without losing a projection update", async () => {
    await openTheFork();
    const before = await db.character.findUniqueOrThrow({ where: { id: characterId } });

    // Two different quests, both legal, turned in at the same instant. Each
    // transaction reads and writes the same character row and the same ledger,
    // which is exactly the lost-update shape Serializable has to prevent.
    const [a, b] = await raceTheFork();

    expect(a.ok, a.ok ? "" : a.error).toBe(true);
    expect(b.ok, b.ok ? "" : b.error).toBe(true);

    const after = await db.character.findUniqueOrThrow({ where: { id: characterId } });
    const ledger = await db.xpEntry.aggregate({
      where: { characterId, target: "CHARACTER" },
      _sum: { amount: true },
    });
    // Both awards landed, and the projection equals the ledger rather than
    // whichever transaction wrote last.
    expect(after.totalXp).toBe(ledger._sum.amount);
    expect(after.totalXp).toBeGreaterThan(before.totalXp + XP_BY_DIFFICULTY.STANDARD);
    await expectLedgerConsistent(characterId);
  });

  it("keeps a shared skill's mastery equal to its ledger under a race", async () => {
    await openTheFork();

    // Both `second` and `side` train `focus`, so the two transactions read and
    // write the very same mastery row. Lose one award and the audit says so.
    await raceTheFork();

    const focusLedger = await db.xpEntry.aggregate({
      where: { characterId, skillId: world.skillIds.focus },
      _sum: { amount: true },
    });
    const focusRow = await db.skillMastery.findFirstOrThrow({
      where: { characterId, skillId: world.skillIds.focus },
    });
    expect(focusRow.xp).toBe(focusLedger._sum.amount);
    await expectLedgerConsistent(characterId);
  });
});

describe("optimistic concurrency", () => {
  it("refuses a completion that names a stale version", async () => {
    await expectOk(acceptQuest(userId, { questId: world.questIds.root }));

    const result = await completeQuest(userId, {
      questId: world.questIds.root,
      criteriaChecked: ROOT_CRITERIA,
      expectedVersion: 99,
    });

    expect(result.ok).toBe(false);
    expect(result.ok ? null : result.error).toBe("E_VERSION_CONFLICT");
    expect(await db.xpEntry.count({ where: { characterId } })).toBe(0);
  });

  it("accepts the version the client actually last saw", async () => {
    await expectOk(acceptQuest(userId, { questId: world.questIds.root }));
    const row = await db.questProgress.findFirstOrThrow({ where: { characterId } });

    const patch = await expectOk(
      completeQuest(userId, {
        questId: world.questIds.root,
        criteriaChecked: ROOT_CRITERIA,
        expectedVersion: row.version,
      }),
    );
    expect(patch.xp.gained).toBe(XP_BY_DIFFICULTY.EASY);

    const after = await db.questProgress.findFirstOrThrow({ where: { characterId } });
    expect(after.version).toBe(row.version + 1);
  });

  it("lets only one of two mutations at the same version commit", async () => {
    await expectOk(acceptQuest(userId, { questId: world.questIds.root }));
    const row = await db.questProgress.findFirstOrThrow({ where: { characterId } });

    const send = () =>
      completeQuest(userId, {
        questId: world.questIds.root,
        criteriaChecked: ROOT_CRITERIA,
        expectedVersion: row.version,
      });
    const results = await Promise.all([send(), send()]);

    const awarded = results.filter((result) => result.ok && result.value.xp.gained > 0);
    expect(awarded).toHaveLength(1);
    expect(await db.xpEntry.count({ where: { characterId } })).toBe(3);
    await expectLedgerConsistent(characterId);
  });
});

describe("serializable retry", () => {
  const serializationFailure = () =>
    new Error("could not serialize access due to read/write dependencies among transactions (40001)");

  it("retries a serialization failure and rolls back the failed attempt", async () => {
    const onRetry = vi.fn();
    const before = await db.character.findUniqueOrThrow({ where: { id: characterId } });

    const attempts: number[] = [];
    const result = await runSerializable(
      async (tx, attempt) => {
        attempts.push(attempt);
        // Both attempts write; only the second one commits, so the increment
        // must land exactly once.
        await tx.character.update({
          where: { id: characterId },
          data: { hubTileX: { increment: 1 } },
        });
        if (attempt === 1) throw serializationFailure();
        return "committed";
      },
      { onRetry },
    );

    expect(result).toBe("committed");
    expect(attempts).toEqual([1, 2]);
    expect(onRetry).toHaveBeenCalledTimes(1);

    const after = await db.character.findUniqueOrThrow({ where: { id: characterId } });
    expect(after.hubTileX, "the aborted attempt must leave nothing behind").toBe(
      before.hubTileX + 1,
    );
  });

  it("gives up after three attempts", async () => {
    const onRetry = vi.fn();
    let attempts = 0;

    await expect(
      runSerializable(
        async () => {
          attempts += 1;
          throw serializationFailure();
        },
        { onRetry },
      ),
    ).rejects.toBeInstanceOf(RetryExhaustedError);

    expect(attempts).toBe(3);
    expect(onRetry).toHaveBeenCalledTimes(3);
  });

  it("does not retry a failure PostgreSQL did not call a serialization failure", async () => {
    let attempts = 0;
    const real = new Error("null value in column violates not-null constraint");

    await expect(
      runSerializable(async () => {
        attempts += 1;
        throw real;
      }),
    ).rejects.toBe(real);
    expect(attempts).toBe(1);
  });

  it("recovers from a REAL 40001 raised by PostgreSQL", async () => {
    // A genuine read-write dependency cycle: each transaction reads the row the
    // other is about to write. PostgreSQL aborts one of them on commit.
    const second = await createCharacter((await createUser()).id);
    const arrive = barrier(2);
    const onRetry = vi.fn();

    const cross = (readId: string, writeId: string) =>
      runSerializable(
        async (tx, attempt) => {
          const row = await tx.character.findUniqueOrThrow({
            where: { id: readId },
            select: { hubTileY: true },
          });
          // Only the first attempt is held at the barrier. Forcing the retries
          // to interleave too would just reproduce the same cycle until the
          // budget ran out, which would prove nothing about recovery.
          if (attempt === 1) await arrive();
          await tx.character.update({
            where: { id: writeId },
            data: { hubTileY: row.hubTileY + 1 },
          });
          return writeId;
        },
        { onRetry },
      );

    const settled = await Promise.all([
      cross(second.id, characterId),
      cross(characterId, second.id),
    ]);

    // Both completed, because the loser was retried rather than failed.
    expect(settled.sort()).toEqual([characterId, second.id].sort());
    expect(onRetry, "PostgreSQL should have aborted one of them").toHaveBeenCalled();
    expect(onRetry.mock.calls.length).toBeLessThanOrEqual(3);
  });
});
