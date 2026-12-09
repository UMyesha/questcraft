import type { CampaignGenerator } from "@/ai/generator";
import { ForgeFailedError, forge, type ForgeStage } from "@/ai/forge";
import { createForgeProviders } from "@/ai/providers";
import type { LlmTransport } from "@/ai/llm";
import { resolveForgePace, type EnvSource } from "@/lib/env";
import { forgeErrorMessage, type ForgeWireEvent } from "@/lib/forgeProtocol";
import {
  FAILURE_CODES,
  GenerationClosedError,
  GenerationError,
  completeGeneration,
  failGeneration,
  recordAttempt,
  recordStage,
} from "./services/generationService";

export interface RunOptions {
  readonly env: EnvSource;
  /** Test seam: replaces the network transport of the LLM provider. */
  readonly transport?: LlmTransport;
  /** Test seam: replaces provider selection entirely. */
  readonly providers?: { readonly primary: CampaignGenerator; readonly fallback?: CampaignGenerator };
  readonly deadlineMs?: number;
}

const sleep = (ms: number) => (ms > 0 ? new Promise<void>((resolve) => setTimeout(resolve, ms)) : Promise.resolve());

/**
 * Runs one reserved generation to a terminal state, reporting as it goes.
 *
 * `emit` is fire-and-forget and may be a no-op: the stream it writes to can
 * close at any moment (the player closed the tab), and that must change
 * NOTHING about the work. The generation continues, records every stage and
 * attempt, persists, and closes its row; a reconnecting client reads the result
 * from the status endpoint. This function never throws.
 */
export async function runGeneration(
  generation: { readonly id: string; readonly userId: string; readonly goalText: string },
  listener: (event: ForgeWireEvent) => void,
  options: RunOptions,
): Promise<void> {
  // A listener that has gone away (or throws) must never stop the work.
  const emit = (event: ForgeWireEvent) => {
    try {
      listener(event);
    } catch {
      /* the stream is gone; the status endpoint will tell the story */
    }
  };
  const pace = resolveForgePace(options.env);
  const providers = options.providers ?? createForgeProviders(options.env, options.transport);
  let ordinal = 0;
  const fail = async (code: string) => {
    await failGeneration(generation.id, code, forgeErrorMessage(code)).catch(() => undefined);
    emit({ type: "failed", generationId: generation.id, code, message: forgeErrorMessage(code) });
  };

  emit({ type: "accepted", generationId: generation.id });
  try {
    for await (const event of forge({ goal: generation.goalText }, { ...providers, ...(options.deadlineMs ? { deadlineMs: options.deadlineMs } : {}) })) {
      switch (event.type) {
        case "stage":
          await recordStage(generation.id, event.stage satisfies ForgeStage);
          await sleep(pace);
          emit({ type: "stage", stage: event.stage, message: event.message });
          break;
        case "draft":
          await sleep(pace);
          emit({ type: "draft", text: event.text.slice(0, 80), unvalidated: true });
          break;
        case "diagnostic":
          emit({ type: "diagnostic", message: event.message });
          break;
        case "attempt":
          await recordAttempt(generation.id, ordinal++, event.attempt);
          break;
        case "validated": {
          const done = await completeGeneration(generation.id, generation.userId, generation.goalText, event.result);
          emit({
            type: "done",
            generationId: generation.id,
            campaignId: done.campaignId,
            title: done.title,
            source: event.result.source,
            fellBack: event.result.source !== providers.primary.source,
          });
          return;
        }
      }
    }
    /* c8 ignore next 2 -- forge always ends in validated or throws */
    await fail(FAILURE_CODES.noValidCampaign);
  } catch (error) {
    if (error instanceof ForgeFailedError) return fail(FAILURE_CODES.noValidCampaign);
    if (error instanceof GenerationClosedError) {
      emit({ type: "failed", generationId: generation.id, code: FAILURE_CODES.interrupted, message: forgeErrorMessage(FAILURE_CODES.interrupted) });
      return;
    }
    if (error instanceof GenerationError && error.code === "E_CAMPAIGN_ACTIVE") return fail(FAILURE_CODES.campaignActive);
    // Name only: a message could carry SQL or provider detail.
    console.error(`[forge] generation ${generation.id} failed: ${error instanceof Error ? error.name : "unknown"}`);
    return fail(FAILURE_CODES.persistence);
  }
}
