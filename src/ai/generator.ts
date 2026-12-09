/**
 * The frozen generator interface (docs/PLAN.md §O, "Working without an LLM").
 *
 * A generator PRODUCES; it never validates, never persists and never touches
 * Prisma. Its only output that matters is a `candidate` frame carrying raw,
 * untrusted data, which the forge then sends through the one validation
 * pipeline (`validateCampaign`). Progress and preview frames are presentation:
 * a preview is an UNVALIDATED draft fragment and is labelled as such all the
 * way to the screen.
 */
import type { CampaignSource } from "@prisma/client";
import type { GateIssue } from "@/domain/campaign/contract";

export interface GoalInput {
  /** The visitor's ambition, already bounded and whitespace-normalised by Gate 0. */
  readonly goal: string;
}

export type GenerationFrame =
  | { readonly kind: "progress"; readonly stage: "CLASSIFYING" | "DRAFTING"; readonly message: string }
  /** An unvalidated draft fragment (a region title as it is written). Never authoritative. */
  | { readonly kind: "preview"; readonly text: string }
  /** The provider's complete output. Untrusted until it passes every gate. */
  | { readonly kind: "candidate"; readonly raw: unknown; readonly model: string | null };

export interface CampaignGenerator {
  readonly source: CampaignSource;
  generate(input: GoalInput, signal: AbortSignal): AsyncIterable<GenerationFrame>;
  /**
   * Optional, bounded second chance for providers that can take feedback (the
   * LLM). Receives only issue paths and codes — never the rejected content
   * echoed back. Called at most once per generation.
   */
  repair?(input: GoalInput, issues: readonly GateIssue[], signal: AbortSignal): AsyncIterable<GenerationFrame>;
}

/** Thrown by a provider when its own deadline passes, so the forge can record TIMED_OUT. */
export class GenerationTimeoutError extends Error {
  constructor(message = "the provider did not answer in time") {
    super(message);
    this.name = "GenerationTimeoutError";
  }
}

/** Thrown when a provider declines or returns nothing usable; the message is internal only. */
export class ProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderError";
  }
}
