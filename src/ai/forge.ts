/**
 * The forge: drives a provider, validates what it produced, repairs or falls
 * back, and reports every step as an event. It never touches the database —
 * the server layer records attempts and stages, persists the validated write
 * model, and only THEN announces DONE.
 *
 *   primary.generate ─► VALIDATING ─► ok ───────────────────────► validated
 *                              └─► rejected ─► REPAIRING (once, if the
 *                                  provider can repair) ─► VALIDATING ─► ok
 *   any error / timeout / final rejection ─► FALLBACK ─► template ─► validated
 *
 * The fallback runs on a fresh signal: an exhausted LLM deadline must not stop
 * the template, which needs no network and finishes in milliseconds.
 */
import type { CampaignSource } from "@prisma/client";
import type { GateIssue, RepairNote } from "@/domain/campaign/contract";
import type { CampaignWriteModel } from "@/domain/campaign/ingest";
import {
  GenerationTimeoutError,
  type CampaignGenerator,
  type GenerationFrame,
  type GoalInput,
} from "./generator";
import { validateCampaign } from "./validate";

export const FORGE_DEADLINE_MS = 38_000;

export type ForgeStage = "CLASSIFYING" | "DRAFTING" | "VALIDATING" | "REPAIRING" | "FALLBACK";

export type AttemptOutcome = "ACCEPTED" | "REJECTED" | "ERRORED" | "TIMED_OUT";

export interface AttemptRecord {
  readonly source: CampaignSource;
  readonly model: string | null;
  readonly outcome: AttemptOutcome;
  /** Internal, sanitised: an error class or gate codes. Never provider text. */
  readonly reason: string | null;
  readonly durationMs: number;
}

export interface ForgeResult {
  readonly model: CampaignWriteModel;
  readonly source: CampaignSource;
  readonly providerModel: string | null;
  readonly notes: readonly RepairNote[];
  readonly diagnostic: string | null;
  /** The accepted raw output, kept for audit. */
  readonly rawOutput: unknown;
}

export type ForgeEvent =
  | { readonly type: "stage"; readonly stage: ForgeStage; readonly message: string }
  /** Unvalidated draft text, for presentation only. */
  | { readonly type: "draft"; readonly text: string }
  | { readonly type: "diagnostic"; readonly message: string }
  | { readonly type: "attempt"; readonly attempt: AttemptRecord }
  | { readonly type: "validated"; readonly result: ForgeResult };

export class ForgeFailedError extends Error {
  constructor() {
    super("no provider produced a valid campaign");
    this.name = "ForgeFailedError";
  }
}

export const FORGE_MESSAGES = Object.freeze({
  validating: "The scribes check the decree…",
  repairing: "The scribes return the decree for correction…",
  fallback: "The Oracle is resting. The Guild archivist drafted your campaign from the old records.",
});

export interface ForgeOptions {
  readonly primary: CampaignGenerator;
  /** Absent when the primary IS the template. */
  readonly fallback?: CampaignGenerator;
  readonly signal?: AbortSignal;
  readonly deadlineMs?: number;
  readonly now?: () => number;
}

type Collected =
  | { readonly ok: true; readonly raw: unknown; readonly model: string | null }
  | { readonly ok: false; readonly outcome: "ERRORED" | "TIMED_OUT"; readonly reason: string };

function reasonOf(issues: readonly GateIssue[]): string {
  const codes = [...new Set(issues.map((found) => `${found.gate}:${found.code}`))];
  return codes.slice(0, 8).join(", ");
}

export async function* forge(input: GoalInput, options: ForgeOptions): AsyncGenerator<ForgeEvent, void, undefined> {
  const now = options.now ?? Date.now;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new GenerationTimeoutError()), options.deadlineMs ?? FORGE_DEADLINE_MS);
  const deadline = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal;

  // Runs one provider call, forwarding presentation frames as events.
  async function* collect(frames: AsyncIterable<GenerationFrame>): AsyncGenerator<ForgeEvent, Collected, undefined> {
    let candidate: { raw: unknown; model: string | null } | null = null;
    try {
      for await (const frame of frames) {
        if (frame.kind === "progress") yield { type: "stage", stage: frame.stage, message: frame.message };
        else if (frame.kind === "preview") yield { type: "draft", text: frame.text };
        else candidate = { raw: frame.raw, model: frame.model };
      }
    } catch (error) {
      if (error instanceof GenerationTimeoutError || (deadline.aborted && deadline.reason instanceof GenerationTimeoutError))
        return { ok: false, outcome: "TIMED_OUT", reason: "deadline exceeded" };
      return { ok: false, outcome: "ERRORED", reason: error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 200) : "unknown error" };
    }
    if (!candidate) return { ok: false, outcome: "ERRORED", reason: "no candidate produced" };
    return { ok: true, ...candidate };
  }

  // Validates one candidate; returns the result or the issues.
  async function* attempt(
    generator: CampaignGenerator,
    frames: AsyncIterable<GenerationFrame>,
  ): AsyncGenerator<ForgeEvent, { result: ForgeResult } | { issues: readonly GateIssue[] } | null, undefined> {
    const started = now();
    const collected = yield* collect(frames);
    if (!collected.ok) {
      yield { type: "attempt", attempt: { source: generator.source, model: null, outcome: collected.outcome, reason: collected.reason, durationMs: now() - started } };
      return null;
    }
    yield { type: "stage", stage: "VALIDATING", message: FORGE_MESSAGES.validating };
    const outcome = validateCampaign(collected.raw);
    const durationMs = now() - started;
    if (!outcome.ok) {
      yield { type: "attempt", attempt: { source: generator.source, model: collected.model, outcome: "REJECTED", reason: reasonOf(outcome.issues), durationMs } };
      return { issues: outcome.issues };
    }
    yield { type: "attempt", attempt: { source: generator.source, model: collected.model, outcome: "ACCEPTED", reason: null, durationMs } };
    return {
      result: {
        model: outcome.model,
        source: generator.source,
        providerModel: collected.model,
        notes: outcome.notes,
        diagnostic: outcome.diagnostic,
        rawOutput: collected.raw,
      },
    };
  }

  function* accept(result: ForgeResult): Generator<ForgeEvent, void, undefined> {
    if (result.diagnostic) yield { type: "diagnostic", message: result.diagnostic };
    yield { type: "validated", result };
  }

  try {
    const { primary } = options;
    let outcome = yield* attempt(primary, primary.generate(input, deadline));
    if (outcome && "issues" in outcome && primary.repair && !deadline.aborted) {
      yield { type: "stage", stage: "REPAIRING", message: FORGE_MESSAGES.repairing };
      outcome = yield* attempt(primary, primary.repair(input, outcome.issues, deadline));
    }
    if (outcome && "result" in outcome) {
      yield* accept(outcome.result);
      return;
    }

    const { fallback } = options;
    if (!fallback) throw new ForgeFailedError();
    yield { type: "stage", stage: "FALLBACK", message: FORGE_MESSAGES.fallback };
    const rescue = yield* attempt(fallback, fallback.generate(input, options.signal ?? new AbortController().signal));
    if (rescue && "result" in rescue) {
      yield* accept(rescue.result);
      return;
    }
    throw new ForgeFailedError();
  } finally {
    clearTimeout(timer);
  }
}
