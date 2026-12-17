import { randomUUID } from "node:crypto";
import { AVAILABLE, diffAvailability, type Availability } from "@/domain/quests/availability";
import { planQuestCompletion } from "@/domain/quests/completion";
import { stateOf, transition, type TransitionError } from "@/domain/quests/stateMachine";
import { err, ok, type Result } from "@/domain/result";
import type { CampaignStatus } from "@/domain/types";
import type {
  MasteryPatchEntry,
  QuestPatchEntry,
  WorldPatch,
} from "@/domain/world/snapshot.types";
import { levelFromXp } from "@/domain/xp/curve";
import { rankFromXp, type SkillRank } from "@/domain/xp/mastery";
import { db } from "../db";
import { isUniqueViolation } from "../prismaErrors";
import { RetryExhaustedError } from "../retry";
import { runSerializable, type Tx } from "../tx";
import {
  completeQuestSchema,
  criteriaWithinBound,
  questIdSchema,
  trackQuestSchema,
} from "../validation";
import {
  assembleFacts,
  loadCampaignGraph,
  loadMutableFacts,
  loadWorldFacts,
  type CampaignGraph,
  type QuestFactRow,
  type WorldFacts,
} from "../worldFacts";
import { ownedCharacterWhere } from "../ownership";

/**
 * Quest mutations — the only place the world changes.
 *
 * Every rule comes from `src/domain`: the state machine decides whether a
 * transition is legal, the prerequisite engine decides availability, the rubric
 * decides XP, the curve decides the level, and `planQuestCompletion` decides
 * every ledger row before a single write happens. This file composes those with
 * I/O and nothing more. If a game rule ever appears below, the boundary has
 * leaked.
 *
 * Four properties the implementation is shaped around:
 *
 *  1. **Availability is re-checked inside the transaction.** The Quest Log's
 *     opinion is a UI hint; the only decision that counts is the one made here,
 *     against rows read under Serializable isolation.
 *  2. **The database owns idempotency.** Awards carry a server-derived key under
 *     a unique constraint, so a duplicate cannot be written — not "is unlikely
 *     to be", cannot. An application-level "have we awarded this?" read would be
 *     a TOCTOU race that two concurrent requests both pass.
 *  3. **Projections are recomputed from the ledger**, not from the value just
 *     read. `totalXp` becomes `SUM(ledger)`, so the projection cannot drift from
 *     its authority even under a retry, and `auditCharacter` checks exactly that
 *     equality.
 *  4. **A failure after a write must abort the transaction.** Returning an error
 *     value from inside `$transaction` would COMMIT the partial work, so every
 *     post-write failure throws `TransactionAbort` instead.
 */

export type QuestServiceError =
  | TransitionError
  | "E_INVALID_INPUT"
  | "E_NO_CHARACTER"
  | "E_QUEST_NOT_FOUND"
  | "E_VERSION_CONFLICT"
  | "E_RETRY_EXHAUSTED";

export type QuestResult = Result<WorldPatch, QuestServiceError>;

/** Thrown to roll back after a write; never escapes this module. */
class TransactionAbort extends Error {
  constructor(readonly reason: QuestServiceError) {
    super(`transaction aborted: ${reason}`);
    this.name = "TransactionAbort";
  }
}

/* ── Shared derivation ──────────────────────────────────────────────────── */

function campaignStatusOf(facts: WorldFacts): CampaignStatus {
  // No campaign means nothing is actionable, which the machine expresses as
  // E_CAMPAIGN_INACTIVE rather than a special case here.
  return facts.campaign?.status ?? "ARCHIVED";
}

function levelOf(facts: WorldFacts): number {
  return levelFromXp(facts.character.totalXp).level;
}

/** The same projection the snapshot uses: reachable once touched or available. */
function unlockedRegionIds(facts: WorldFacts): Set<string> {
  const unlocked = new Set<string>();
  for (const region of facts.regions) {
    const reachable = region.questIds.some(
      (questId) =>
        facts.availabilityById.get(questId)?.kind === "AVAILABLE" ||
        facts.progressByQuestId.has(questId),
    );
    if (reachable) unlocked.add(region.id);
  }
  return unlocked;
}

function unlockedSkillIds(facts: WorldFacts): Set<string> {
  const unlocked = new Set<string>();
  for (const skill of facts.skills) {
    if (facts.masteryBySkillId.has(skill.id) || skill.tier === 0) unlocked.add(skill.id);
  }
  return unlocked;
}

function questEntry(facts: WorldFacts, questId: string, availability?: Availability): QuestPatchEntry {
  return {
    questId,
    progress: facts.progressByQuestId.get(questId)?.status ?? null,
    availability: availability ?? facts.availabilityById.get(questId) ?? AVAILABLE,
  };
}

/**
 * A patch that changes nothing but states the truth.
 *
 * Returned for replays and no-ops. It carries every quest and every mastery row
 * at their current absolute values, so a client that missed an update still
 * converges — and `idempotent: true` tells the game to apply the state in
 * silence. `gained: 0` means no XP floats off the sprite for a replay.
 */
function settledPatch(facts: WorldFacts): WorldPatch {
  const level = levelOf(facts);
  return {
    characterId: facts.character.id,
    campaignId: facts.campaign?.id ?? null,
    revision: facts.character.revision,
    xp: { gained: 0, total: facts.character.totalXp },
    level: { before: level, after: level },
    mastery: [...facts.masteryBySkillId].map(([skillId, entry]) => ({
      skillId,
      xp: entry.xp,
      rank: entry.rank,
      rankChanged: false,
    })),
    quests: facts.quests.map((quest) => questEntry(facts, quest.id)),
    // Empty, not the current set: these fields mean "newly unlocked BY this
    // operation". Reporting everything already unlocked would be harmless to
    // the merge (it is a union) but would make the patch look celebratory, and
    // an accept would set off a fanfare for a region opened an hour ago.
    regionsUnlocked: [],
    skillsUnlocked: [],
    trackedQuestId: facts.character.trackedQuestId,
    campaignCompleted: facts.campaign?.status === "COMPLETED",
    idempotent: true,
  };
}

/** Re-reads outside the aborted transaction and reports the settled truth. */
async function settledResult(
  userId: string,
  requireCompletedQuestId?: string,
): Promise<QuestResult> {
  const facts = await loadWorldFacts(db, userId);
  if (!facts) return err("E_NO_CHARACTER");
  if (
    requireCompletedQuestId !== undefined &&
    facts.progressByQuestId.get(requireCompletedQuestId)?.status !== "COMPLETED"
  ) {
    // The unique constraint fired, but the quest is not in fact completed — so
    // this was a real conflict, not a replay of a successful completion.
    return err("E_VERSION_CONFLICT");
  }
  return ok(settledPatch(facts));
}

interface Loaded {
  readonly facts: WorldFacts;
  readonly quest: QuestFactRow;
}

/** Reads this transaction's view of the mutable rows and joins the graph. */
async function readFacts(tx: Tx, userId: string, graph: CampaignGraph): Promise<WorldFacts | null> {
  const mutable = await loadMutableFacts(tx, userId, graph.campaign?.id ?? null);
  return mutable ? assembleFacts(graph, mutable) : null;
}

function findQuest(
  facts: WorldFacts,
  questId: string,
): Result<Loaded, QuestServiceError> {
  const quest = facts.quests.find((candidate) => candidate.id === questId);
  // A quest outside the caller's own campaign is indistinguishable from one
  // that does not exist, which is the point: ids alone grant nothing.
  if (!quest) return err("E_QUEST_NOT_FOUND");
  return ok({ facts, quest });
}

/**
 * Runs a mutation, mapping the transaction's failure modes onto service errors
 * once.
 *
 * The campaign graph is loaded BEFORE the transaction opens — see
 * `loadCampaignGraph` for why that matters to concurrency — and handed to the
 * work, which reads only the mutable rows inside.
 */
async function runMutation(
  userId: string,
  work: (tx: Tx, graph: CampaignGraph) => Promise<QuestResult>,
  onDuplicate: () => Promise<QuestResult>,
): Promise<QuestResult> {
  try {
    const owner = await db.character.findFirst({
      where: ownedCharacterWhere(userId),
      select: { id: true },
    });
    if (!owner) return err("E_NO_CHARACTER");
    const graph = await loadCampaignGraph(db, owner.id);

    return await runSerializable((tx) => work(tx, graph), {
      // Serialization failures are expected under concurrency, but a storm of
      // them is a design problem rather than bad luck, so they are visible.
      onRetry: (attempt, error) => {
        console.warn(
          `[questService] serialization retry ${attempt}:`,
          error instanceof Error ? error.message : error,
        );
      },
    });
  } catch (error) {
    if (error instanceof TransactionAbort) return err(error.reason);
    // The database refused a duplicate award or a duplicate progress row. That
    // IS the idempotency boundary doing its job.
    if (isUniqueViolation(error)) return onDuplicate();
    if (error instanceof RetryExhaustedError) return err("E_RETRY_EXHAUSTED");
    throw error;
  }
}

/* ── Accept / resume ────────────────────────────────────────────────────── */

/**
 * Accepting a quest, and resuming an abandoned one — the same transition, so
 * the same code path. The accepted quest also becomes the tracked one, which is
 * a selection on the character rather than a state on the quest.
 */
export async function acceptQuest(userId: string, input: unknown): Promise<QuestResult> {
  const parsed = questIdSchema.safeParse(input);
  if (!parsed.success) return err("E_INVALID_INPUT");
  const { questId } = parsed.data;

  return runMutation(
    userId,
    async (tx, graph) => {
      const facts = await readFacts(tx, userId, graph);
      if (!facts) return err("E_NO_CHARACTER");
      const loaded = findQuest(facts, questId);
      if (!loaded.ok) return loaded;
      const { quest } = loaded.value;
      const progress = facts.progressByQuestId.get(questId) ?? null;

      const decision = transition(
        stateOf(progress?.status ?? null),
        { type: "START" },
        {
          availability: facts.availabilityById.get(questId) ?? AVAILABLE,
          campaignStatus: campaignStatusOf(facts),
          requiredCriteria: quest.acceptanceCriteria,
        },
      );
      if (!decision.ok) return err(decision.error);

      // Already in progress: a double-clicked Accept is normal, not an error.
      if (decision.noop) {
        if (facts.character.trackedQuestId === questId) return ok(settledPatch(facts));
        await tx.character.update({
          where: { id: facts.character.id },
          data: { trackedQuestId: questId, revision: { increment: 1 } },
        });
        const after = await reload(tx, userId, graph);
        return ok({ ...settledPatch(after), trackedQuestId: questId });
      }

      if (progress) {
        // Resuming: the CHECK constraint requires abandonedAt to be cleared.
        const resumed = await tx.questProgress.updateMany({
          where: { id: progress.id, characterId: facts.character.id, status: "ABANDONED" },
          data: { status: "IN_PROGRESS", abandonedAt: null, version: { increment: 1 } },
        });
        if (resumed.count === 0) return err("E_VERSION_CONFLICT");
      } else {
        await tx.questProgress.create({
          data: { characterId: facts.character.id, questId, status: "IN_PROGRESS" },
        });
      }

      await tx.character.update({
        where: { id: facts.character.id },
        data: { trackedQuestId: questId, revision: { increment: 1 } },
      });

      const after = await reload(tx, userId, graph);
      return ok({
        ...settledPatch(after),
        quests: [questEntry(after, questId)],
        trackedQuestId: questId,
        idempotent: false,
      });
    },
    () => settledResult(userId),
  );
}

/* ── Abandon ───────────────────────────────────────────────────────────── */

export async function abandonQuest(userId: string, input: unknown): Promise<QuestResult> {
  const parsed = questIdSchema.safeParse(input);
  if (!parsed.success) return err("E_INVALID_INPUT");
  const { questId } = parsed.data;

  return runMutation(
    userId,
    async (tx, graph) => {
      const facts = await readFacts(tx, userId, graph);
      if (!facts) return err("E_NO_CHARACTER");
      const loaded = findQuest(facts, questId);
      if (!loaded.ok) return loaded;
      const { quest } = loaded.value;
      const progress = facts.progressByQuestId.get(questId) ?? null;

      const decision = transition(
        stateOf(progress?.status ?? null),
        { type: "ABANDON" },
        {
          availability: facts.availabilityById.get(questId) ?? AVAILABLE,
          campaignStatus: campaignStatusOf(facts),
          requiredCriteria: quest.acceptanceCriteria,
        },
      );
      if (!decision.ok) return err(decision.error);
      if (decision.noop) return ok(settledPatch(facts));

      const abandoned = await tx.questProgress.updateMany({
        where: { id: progress!.id, characterId: facts.character.id, status: "IN_PROGRESS" },
        data: { status: "ABANDONED", abandonedAt: new Date(), version: { increment: 1 } },
      });
      if (abandoned.count === 0) return err("E_VERSION_CONFLICT");

      // You cannot track a road you walked away from.
      const clearsTracked = facts.character.trackedQuestId === questId;
      await tx.character.update({
        where: { id: facts.character.id },
        data: { revision: { increment: 1 }, ...(clearsTracked ? { trackedQuestId: null } : {}) },
      });

      const after = await reload(tx, userId, graph);
      return ok({
        ...settledPatch(after),
        quests: [questEntry(after, questId)],
        ...(clearsTracked ? { trackedQuestId: null } : {}),
        idempotent: false,
      });
    },
    () => settledResult(userId),
  );
}

/* ── Track ─────────────────────────────────────────────────────────────── */

/**
 * Changes which quest the HUD follows. A selection, not a transition — but it
 * may only point at a quest the character has actually accepted.
 */
export async function trackQuest(userId: string, input: unknown): Promise<QuestResult> {
  const parsed = trackQuestSchema.safeParse(input);
  if (!parsed.success) return err("E_INVALID_INPUT");
  const { questId } = parsed.data;

  return runMutation(
    userId,
    async (tx, graph) => {
      const facts = await readFacts(tx, userId, graph);
      if (!facts) return err("E_NO_CHARACTER");

      if (questId !== null) {
        if (!facts.quests.some((quest) => quest.id === questId)) return err("E_QUEST_NOT_FOUND");
        const status = facts.progressByQuestId.get(questId)?.status ?? null;
        if (status !== "IN_PROGRESS") return err("E_NOT_ACCEPTED");
      }

      if (facts.character.trackedQuestId === questId) return ok(settledPatch(facts));

      await tx.character.update({
        where: { id: facts.character.id },
        data: { trackedQuestId: questId, revision: { increment: 1 } },
      });

      const after = await reload(tx, userId, graph);
      return ok({ ...settledPatch(after), trackedQuestId: questId, idempotent: false });
    },
    () => settledResult(userId),
  );
}

/* ── Complete ──────────────────────────────────────────────────────────── */

/**
 * Turning a quest in: the one transactional path that matters.
 *
 * Everything below happens inside a single Serializable transaction — the
 * availability re-check, the state-machine validation, the criteria check, the
 * versioned write, every ledger row, both projections, the campaign transition,
 * and the before/after evaluation the patch is built from. Nothing observable
 * happens outside it, and no step can land without the others.
 */
export async function completeQuest(userId: string, input: unknown): Promise<QuestResult> {
  // Before zod: an oversized criteria array is refused by its length alone.
  if (!criteriaWithinBound(input)) return err("E_INVALID_INPUT");
  const parsed = completeQuestSchema.safeParse(input);
  if (!parsed.success) return err("E_INVALID_INPUT");
  const { questId, criteriaChecked, expectedVersion } = parsed.data;

  return runMutation(
    userId,
    async (tx, graph) => {
      // 1–2. Ownership, then the facts. `loadMutableFacts` scopes by the
      //      session's user id in the WHERE clause, inside this transaction; a
      //      quest id alone reaches nothing.
      const facts = await readFacts(tx, userId, graph);
      if (!facts) return err("E_NO_CHARACTER");
      const loaded = findQuest(facts, questId);
      if (!loaded.ok) return loaded;
      const { quest } = loaded.value;
      const progress = facts.progressByQuestId.get(questId) ?? null;

      // A replay of this very completion: state is already correct, so report it
      // and let the client suppress the celebration.
      if (progress?.status === "COMPLETED") return ok(settledPatch(facts));

      // 3–5. Availability, the transition, and the attested criteria — all
      //      judged by the domain, against rows read in this transaction.
      const decision = transition(
        stateOf(progress?.status ?? null),
        { type: "COMPLETE", criteriaChecked: new Set(criteriaChecked) },
        {
          availability: facts.availabilityById.get(questId) ?? AVAILABLE,
          campaignStatus: campaignStatusOf(facts),
          requiredCriteria: quest.acceptanceCriteria,
        },
      );
      if (!decision.ok) return err(decision.error);

      // The machine only permits COMPLETE from IN_PROGRESS, so a row exists.
      const row = progress as NonNullable<typeof progress>;

      // 6–7. The versioned write. Narrowing on the status as well as the version
      //      means a concurrent completion cannot be overwritten even when the
      //      client sent no version at all.
      const written = await tx.questProgress.updateMany({
        where: {
          id: row.id,
          characterId: facts.character.id,
          status: "IN_PROGRESS",
          ...(expectedVersion === undefined ? {} : { version: expectedVersion }),
        },
        data: {
          status: "COMPLETED",
          completedAt: new Date(),
          criteriaChecked: [...new Set(criteriaChecked)],
          version: { increment: 1 },
        },
      });
      if (written.count === 0) {
        // Nothing has been written yet, so returning here is safe. Which of the
        // two reasons it was decides what the caller is told: another tab
        // getting there first is a replay, a stale version is a conflict.
        const current = await tx.questProgress.findUnique({
          where: { id: row.id },
          select: { status: true },
        });
        if (current?.status === "COMPLETED") return ok(settledPatch(await reload(tx, userId, graph)));
        return err("E_VERSION_CONFLICT");
      }

      const completedAfter = new Set([...facts.completedQuestIds, questId]);
      const chain = facts.chains.find((candidate) => candidate.id === quest.chainId);
      const region = facts.regions.find((candidate) => candidate.id === quest.regionId);
      const campaign = facts.campaign;
      if (!chain || !region || !campaign) throw new TransactionAbort("E_QUEST_NOT_FOUND");

      // 8–10. Every row to write, decided by a pure function first.
      const plan = planQuestCompletion({
        questProgressId: row.id,
        questId,
        difficulty: quest.difficulty,
        kind: quest.kind,
        skillIds: quest.skillIds,
        chain: { id: chain.id, questIds: chain.questIds },
        region: { id: region.id, questIds: region.questIds },
        campaign: { id: campaign.id, bossQuestIds: facts.bossQuestIds },
        completedQuestIds: completedAfter,
      });

      // No `skipDuplicates`: if a key already exists the write MUST fail, so the
      // replay is handled explicitly. Skipping would silently write a partial
      // award set the moment the key set ever changed.
      await tx.xpEntry.createMany({
        data: plan.entries.map((entry) => ({
          characterId: facts.character.id,
          target: entry.target,
          skillId: entry.skillId,
          amount: entry.amount,
          reason: entry.reason,
          sourceType: entry.sourceType,
          sourceId: entry.sourceId,
          idempotencyKey: entry.idempotencyKey,
        })),
      });

      /*
       * 9. Projections.
       *
       * Added to the values this transaction already read, rather than
       * re-summed from the ledger. Both are correct — the read-then-write on
       * the character row is the dependency Serializable protects, so two
       * completions for the same character conflict and the loser retries —
       * but `SUM(XpEntry)` would cost two more reads whose WHERE clause the
       * planner satisfies with a sequential scan while the table is small, and
       * a sequential scan under Serializable takes a RELATION-level predicate
       * lock. That makes completions for unrelated characters conflict with
       * each other, which is both wasteful and, under load, fatal to the retry
       * budget. `auditCharacter` independently re-sums the ledger and asserts
       * this arithmetic afterwards.
       */
      const totalXp = facts.character.totalXp + plan.characterXp;
      const levelBefore = levelOf(facts);
      const levelAfter = levelFromXp(totalXp).level;

      const mastery: MasteryPatchEntry[] = [];
      for (const award of plan.masteryAwards) {
        const previous = facts.masteryBySkillId.get(award.skillId);
        const xp = (previous?.xp ?? 0) + award.amount;
        const rank = rankFromXp(xp);
        await writeMastery(tx, facts.character.id, award.skillId, xp, rank);
        mastery.push({
          skillId: award.skillId,
          xp,
          rank,
          rankChanged: (previous?.rank ?? rankFromXp(0)) !== rank,
        });
      }

      // 12. The guarded ACTIVE → COMPLETED compare-and-set.
      let campaignCompleted = false;
      if (plan.campaignCompleted) {
        const flipped = await tx.campaign.updateMany({
          where: { id: campaign.id, status: "ACTIVE" },
          data: { status: "COMPLETED" },
        });
        // The machine already refused a non-ACTIVE campaign, so a miss means
        // someone changed it mid-transaction. Roll back rather than leave a
        // CAMPAIGN_CLEARED ledger row with no transition behind it.
        if (flipped.count !== 1) throw new TransactionAbort("E_VERSION_CONFLICT");
        campaignCompleted = true;
      }

      // A cleared quest cannot be the tracked one, and a cleared campaign tracks
      // nothing at all.
      const clearsTracked = facts.character.trackedQuestId === questId || campaignCompleted;
      await tx.character.update({
        where: { id: facts.character.id },
        data: {
          totalXp,
          level: levelAfter,
          revision: { increment: 1 },
          ...(clearsTracked ? { trackedQuestId: null } : {}),
        },
      });

      // 11. What moved: the same loader, re-read inside this transaction, so the
      //     "after" evaluation is exactly what a fresh snapshot would produce.
      const after = await reload(tx, userId, graph);
      const changes = diffAvailability(facts.availabilityById, after.availabilityById);
      const quests: QuestPatchEntry[] = changes.map((change) =>
        questEntry(after, change.questId, change.availability),
      );
      // The turned-in quest moved in progress even if its availability did not.
      if (!changes.some((change) => change.questId === questId)) {
        quests.push(questEntry(after, questId));
      }

      const regionsBefore = unlockedRegionIds(facts);
      const skillsBefore = unlockedSkillIds(facts);

      // 13. The patch: absolute post-mutation values, never deltas the client
      //     would have to add up for itself.
      return ok({
        characterId: facts.character.id,
        campaignId: campaign.id,
        revision: after.character.revision,
        xp: { gained: plan.characterXp, total: totalXp },
        level: { before: levelBefore, after: levelAfter },
        mastery,
        quests,
        regionsUnlocked: [...unlockedRegionIds(after)].filter((id) => !regionsBefore.has(id)),
        skillsUnlocked: [...unlockedSkillIds(after)].filter((id) => !skillsBefore.has(id)),
        ...(clearsTracked ? { trackedQuestId: null } : {}),
        campaignCompleted,
        idempotent: false,
      });
    },
    // The ledger's unique constraint refused this award: it has already been
    // granted. Report the settled state instead of granting it twice.
    () => settledResult(userId, questId),
  );
}

/* ── I/O helpers ───────────────────────────────────────────────────────── */

/**
 * Re-reads the mutable rows after the writes, reusing the graph. This is how
 * the "after" evaluation is produced: the same loader and the same domain
 * function the snapshot uses, so the patch cannot disagree with what the next
 * page load will say.
 */
async function reload(tx: Tx, userId: string, graph: CampaignGraph): Promise<WorldFacts> {
  const facts = await readFacts(tx, userId, graph);
  // The character was read moments ago in this same transaction.
  if (!facts) throw new TransactionAbort("E_NO_CHARACTER");
  return facts;
}

/**
 * A single atomic upsert of the mastery projection.
 *
 * Prisma's `upsert` is a read-then-write and can raise a unique violation when
 * two completions touch the same skill at once — which would be mistaken for a
 * duplicate AWARD by the caller. `ON CONFLICT DO UPDATE` cannot fail that way,
 * and the Serializable isolation above is what keeps the summed value correct.
 */
async function writeMastery(
  tx: Tx,
  characterId: string,
  skillId: string,
  xp: number,
  rank: SkillRank,
): Promise<void> {
  await tx.$executeRaw`
    INSERT INTO "SkillMastery" ("id", "characterId", "skillId", "xp", "rank", "updatedAt")
    VALUES (${randomUUID()}, ${characterId}, ${skillId}, ${xp}, ${rank}::"SkillRank", NOW())
    ON CONFLICT ("characterId", "skillId")
    DO UPDATE SET "xp" = EXCLUDED."xp", "rank" = EXCLUDED."rank", "updatedAt" = NOW()
  `;
}
