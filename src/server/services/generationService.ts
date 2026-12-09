import { Prisma, type CampaignGeneration } from "@prisma/client";
import type { AttemptRecord, ForgeResult } from "@/ai/forge";
import { db } from "../db";
import { isUniqueViolation } from "../prismaErrors";
import type { Tx } from "../tx";
import { persistCampaign } from "./persistCampaign";

/**
 * The generation lifecycle (docs/PLAN.md §O, "Streaming request, no queue").
 *
 *   reserve ─► PENDING ─► (stages, attempts) ─► READY   (campaign persisted)
 *                                         └──► FAILED  (stable error code)
 *
 * Every transition out of PENDING is a guarded `updateMany … WHERE status =
 * 'PENDING'`, so a terminal state is final: a late writer, a stale sweep and a
 * persistence attempt can never overwrite one another's result.
 *
 * Concurrency is settled in the database, never with an in-process lock:
 *  - every reservation and every persistence first takes the character row
 *    `FOR UPDATE`, so a user's generation writes are serialised;
 *  - the partial unique index `generation_one_pending_per_user` admits at most
 *    one PENDING row per user even if that lock were bypassed;
 *  - `(userId, requestId)` makes a resubmitted request the SAME generation;
 *  - the partial unique index on ACTIVE campaigns (INV-CAMPAIGN-1) is the last
 *    word on "one active campaign".
 *
 * Read Committed, not Serializable: the row lock already orders the writers,
 * and these transactions never hold a lock while a provider runs — the forge
 * happens between `reserve` and `complete`, outside any transaction.
 */

/** Generations per user per rolling 24 hours. */
export const DAILY_GENERATION_QUOTA = 5;
export const QUOTA_WINDOW_MS = 24 * 60 * 60 * 1000;
/**
 * A PENDING row older than this belongs to a request whose process died (the
 * forge's own deadline is under 40s). It is swept to FAILED lazily, the next
 * time its owner reserves or asks for status.
 */
export const STALE_GENERATION_MS = 3 * 60 * 1000;

/** Error codes the player can be shown a sentence for. Never provider text. */
export const GENERATION_ERRORS = [
  "E_NO_CHARACTER",
  "E_CAMPAIGN_ACTIVE",
  "E_GENERATION_IN_PROGRESS",
  "E_QUOTA_EXCEEDED",
] as const;
export type GenerationErrorCode = (typeof GENERATION_ERRORS)[number];

export class GenerationError extends Error {
  constructor(
    readonly code: GenerationErrorCode,
    readonly generationId: string | null = null,
  ) {
    super(code);
    this.name = "GenerationError";
  }
}

/** Stable FAILED codes. */
export const FAILURE_CODES = {
  interrupted: "E_INTERRUPTED",
  noValidCampaign: "E_NO_VALID_CAMPAIGN",
  persistence: "E_PERSISTENCE",
  campaignActive: "E_CAMPAIGN_ACTIVE",
} as const;

export type Reservation =
  | { readonly kind: "new"; readonly generation: CampaignGeneration; readonly characterId: string }
  /** The same requestId was seen before: no new work, no quota. */
  | { readonly kind: "replay"; readonly generation: CampaignGeneration; readonly characterId: string };

async function lockCharacter(tx: Tx, userId: string): Promise<string | null> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Character" WHERE "userId" = ${userId} FOR UPDATE`;
  return rows[0]?.id ?? null;
}

async function sweepStale(client: Tx | typeof db, userId: string, now: Date): Promise<number> {
  const { count } = await client.campaignGeneration.updateMany({
    where: { userId, status: "PENDING", createdAt: { lt: new Date(now.getTime() - STALE_GENERATION_MS) } },
    data: { status: "FAILED", stage: "FAILED", error: FAILURE_CODES.interrupted, completedAt: now },
  });
  return count;
}

/**
 * Counts generations that consumed the visitor's allowance: every one created
 * in the window except those the SERVER lost (interrupted), which the player
 * did nothing to cause.
 */
async function quotaUsed(tx: Tx, userId: string, now: Date): Promise<number> {
  return tx.campaignGeneration.count({
    where: {
      userId,
      createdAt: { gt: new Date(now.getTime() - QUOTA_WINDOW_MS) },
      // Spelled out: `NOT: { error: X }` is `NOT (error = X)` in SQL, which is
      // NULL — and so silently excluded — for every row whose error IS NULL.
      OR: [{ error: null }, { error: { not: FAILURE_CODES.interrupted } }],
    },
  });
}

export async function reserveGeneration(
  userId: string,
  requestId: string,
  goalText: string,
  now: () => Date = () => new Date(),
): Promise<Reservation> {
  try {
    return await db.$transaction(
      async (tx) => {
        const characterId = await lockCharacter(tx, userId);
        if (!characterId) throw new GenerationError("E_NO_CHARACTER");

        const existing = await tx.campaignGeneration.findUnique({ where: { userId_requestId: { userId, requestId } } });
        if (existing) return { kind: "replay", generation: existing, characterId } as const;

        // The guard comes BEFORE any quota is touched: no generator is invoked
        // and nothing is charged while a campaign is still active.
        const active = await tx.campaign.findFirst({ where: { characterId, status: "ACTIVE" }, select: { id: true } });
        if (active) throw new GenerationError("E_CAMPAIGN_ACTIVE");

        const at = now();
        await sweepStale(tx, userId, at);
        const pending = await tx.campaignGeneration.findFirst({ where: { userId, status: "PENDING" }, select: { id: true } });
        if (pending) throw new GenerationError("E_GENERATION_IN_PROGRESS", pending.id);

        if ((await quotaUsed(tx, userId, at)) >= DAILY_GENERATION_QUOTA) throw new GenerationError("E_QUOTA_EXCEEDED");

        const generation = await tx.campaignGeneration.create({
          data: { userId, requestId, goalText, status: "PENDING", stage: "QUEUED", createdAt: at },
        });
        return { kind: "new", generation, characterId } as const;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  } catch (error) {
    // Only reachable if the row lock were bypassed: the DB still holds the line.
    if (isUniqueViolation(error)) {
      const again = await db.campaignGeneration.findUnique({ where: { userId_requestId: { userId, requestId } } });
      const character = await db.character.findUnique({ where: { userId }, select: { id: true } });
      if (again && character) return { kind: "replay", generation: again, characterId: character.id };
      const pending = await db.campaignGeneration.findFirst({ where: { userId, status: "PENDING" }, select: { id: true } });
      throw new GenerationError("E_GENERATION_IN_PROGRESS", pending?.id ?? null);
    }
    throw error;
  }
}

/** Records the stage a reconnecting client should be shown. No-op once terminal. */
export async function recordStage(generationId: string, stage: string): Promise<void> {
  await db.campaignGeneration.updateMany({ where: { id: generationId, status: "PENDING" }, data: { stage } });
}

export async function recordAttempt(generationId: string, ordinal: number, attempt: AttemptRecord): Promise<void> {
  await db.generationAttempt.create({
    data: {
      generationId,
      ordinal,
      source: attempt.source,
      model: attempt.model,
      outcome: attempt.outcome,
      reason: attempt.reason?.slice(0, 300) ?? null,
      durationMs: Math.max(0, Math.round(attempt.durationMs)),
    },
  });
}

export interface CompletedGeneration {
  readonly campaignId: string;
  readonly title: string;
  readonly revision: number;
}

/**
 * Persists the validated campaign and closes the generation, atomically. If
 * the generation is no longer PENDING (swept as stale) or an ACTIVE campaign
 * appeared meanwhile, nothing is written and the error says why.
 */
export async function completeGeneration(
  generationId: string,
  userId: string,
  goalText: string,
  result: ForgeResult,
  now: () => Date = () => new Date(),
): Promise<CompletedGeneration> {
  return db.$transaction(
    async (tx) => {
      const characterId = await lockCharacter(tx, userId);
      if (!characterId) throw new GenerationError("E_NO_CHARACTER");
      const generation = await tx.campaignGeneration.findFirst({ where: { id: generationId, userId, status: "PENDING" }, select: { id: true } });
      if (!generation) throw new GenerationClosedError();
      const active = await tx.campaign.findFirst({ where: { characterId, status: "ACTIVE" }, select: { id: true } });
      if (active) throw new GenerationError("E_CAMPAIGN_ACTIVE");

      const { campaignId } = await persistCampaign(tx, { characterId, goalText, source: result.source, model: result.model });

      // The world changed shape: bump the revision so any late patch about the
      // previous campaign is recognisably older, and drop a selection that
      // pointed into it. Level, XP, the ledger and the hub position are untouched.
      const character = await tx.character.update({
        where: { id: characterId },
        data: { revision: { increment: 1 }, trackedQuestId: null },
        select: { revision: true },
      });

      const closed = await tx.campaignGeneration.updateMany({
        where: { id: generationId, status: "PENDING" },
        data: {
          status: "READY",
          stage: "DONE",
          source: result.source,
          model: result.providerModel,
          rawOutput: result.rawOutput as Prisma.InputJsonValue,
          diagnostics: { notes: result.notes.map((n) => ({ code: n.code, path: n.path })), message: result.diagnostic } as Prisma.InputJsonValue,
          campaignId,
          completedAt: now(),
        },
      });
      /* c8 ignore next -- the row is locked and was PENDING a moment ago */
      if (closed.count !== 1) throw new GenerationClosedError();
      return { campaignId, title: result.model.title, revision: character.revision };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15_000 },
  );
}

export class GenerationClosedError extends Error {
  constructor() {
    super("the generation is no longer pending");
    this.name = "GenerationClosedError";
  }
}

/** Closes a generation as FAILED. A no-op if it already reached a terminal state. */
export async function failGeneration(generationId: string, code: string, message: string | null, now: () => Date = () => new Date()): Promise<void> {
  await db.campaignGeneration.updateMany({
    where: { id: generationId, status: "PENDING" },
    data: { status: "FAILED", stage: "FAILED", error: code, diagnostics: { message } as Prisma.InputJsonValue, completedAt: now() },
  });
}

export interface GenerationStatusView {
  readonly id: string;
  readonly requestId: string;
  readonly status: "PENDING" | "READY" | "FAILED";
  readonly stage: string;
  readonly source: "LLM" | "TEMPLATE" | "FIXTURE" | null;
  readonly campaignId: string | null;
  readonly campaignTitle: string | null;
  /** The in-world diagnostic sentence, if any. */
  readonly message: string | null;
  readonly error: string | null;
  /** True when the first provider failed and the fallback produced the campaign. */
  readonly fellBack: boolean;
  readonly createdAt: string;
}

const STATUS_SELECT = {
  id: true,
  requestId: true,
  status: true,
  stage: true,
  source: true,
  campaignId: true,
  diagnostics: true,
  error: true,
  createdAt: true,
  campaign: { select: { title: true } },
  attempts: { select: { source: true }, orderBy: { ordinal: "asc" }, take: 1 },
} satisfies Prisma.CampaignGenerationSelect;

type StatusRow = Prisma.CampaignGenerationGetPayload<{ select: typeof STATUS_SELECT }>;

function toView(row: StatusRow): GenerationStatusView {
  const diagnostics = row.diagnostics as { message?: unknown } | null;
  return {
    id: row.id,
    requestId: row.requestId,
    status: row.status,
    stage: row.stage,
    source: row.source,
    campaignId: row.campaignId,
    campaignTitle: row.campaign?.title ?? null,
    message: typeof diagnostics?.message === "string" ? diagnostics.message : null,
    error: row.error,
    fellBack: row.status === "READY" && row.attempts[0] !== undefined && row.attempts[0].source !== row.source,
    createdAt: row.createdAt.toISOString(),
  };
}

/** A generation, only ever through its owner. Sweeps that owner's stale rows first. */
export async function getGenerationStatus(userId: string, generationId: string, now: () => Date = () => new Date()): Promise<GenerationStatusView | null> {
  await sweepStale(db, userId, now());
  const row = await db.campaignGeneration.findFirst({ where: { id: generationId, userId }, select: STATUS_SELECT });
  return row ? toView(row) : null;
}

/** The owner's most recent generation, for a client that reloaded mid-forge. */
export async function getLatestGeneration(userId: string, now: () => Date = () => new Date()): Promise<GenerationStatusView | null> {
  await sweepStale(db, userId, now());
  const row = await db.campaignGeneration.findFirst({ where: { userId }, orderBy: { createdAt: "desc" }, select: STATUS_SELECT });
  return row ? toView(row) : null;
}

/** How many generations the owner may still start in the rolling window. */
export async function remainingQuota(userId: string, now: () => Date = () => new Date()): Promise<number> {
  const used = await db.$transaction((tx) => quotaUsed(tx, userId, now()));
  return Math.max(0, DAILY_GENERATION_QUOTA - used);
}
