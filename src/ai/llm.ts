/**
 * The optional LLM provider (Anthropic Claude via the official SDK).
 *
 * Server-side only: the key is read from the server environment by the factory
 * and handed to the SDK client; it is never logged, never put in a frame, and
 * never reaches a client bundle (nothing under src/components or src/game
 * imports this module).
 *
 * Bounded at every edge:
 *  - input: the ambition is at most 280 characters (Gate 0) inside a fixed prompt;
 *  - output: `max_tokens` caps generation and the reply text is size-checked;
 *  - time: each call has its own deadline (default 20s) AND honours the forge's
 *    overall signal; the SDK's own retries are off, so one attempt is one call;
 *  - repair: at most one, issued by the forge, carrying only issue codes/paths.
 * No tools, no URL fetching, no code execution: the request contains none.
 *
 * Errors are mapped to `GenerationTimeoutError` / `ProviderError` with short,
 * internal messages. Provider response bodies never reach the player.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { GateIssue } from "@/domain/campaign/contract";
import { safetyFlags } from "@/domain/campaign/text";
import type { LLM_EFFORTS } from "@/lib/env";
import {
  GenerationTimeoutError,
  ProviderError,
  type CampaignGenerator,
  type GenerationFrame,
  type GoalInput,
} from "./generator";
import { CAMPAIGN_JSON_SCHEMA, SYSTEM_PROMPT, draftMessage, repairMessage } from "./prompt";
import { issueSummary } from "./validate";

export const DEFAULT_LLM_MODEL = "claude-opus-5-5";
export const DEFAULT_LLM_EFFORT = "low";
export type LlmEffort = (typeof LLM_EFFORTS)[number];
export const LLM_ATTEMPT_TIMEOUT_MS = 20_000;
export const LLM_MAX_TOKENS = 16_000;
/** A reply longer than this is not a campaign; it is refused before parsing. */
export const LLM_MAX_REPLY_CHARS = 120_000;

export interface LlmMessage {
  readonly role: "user" | "assistant";
  readonly content: string;
}

export interface LlmRequest {
  readonly model: string;
  readonly effort: LlmEffort;
  readonly maxTokens: number;
  readonly system: string;
  readonly messages: readonly LlmMessage[];
  readonly schema: Record<string, unknown>;
}

export interface LlmResponse {
  readonly text: string;
  readonly stopReason: string | null;
  readonly model: string;
}

/** The network seam. Tests inject a fake; nothing in the test suite touches the network. */
export type LlmTransport = (request: LlmRequest, signal: AbortSignal) => Promise<LlmResponse>;

export function anthropicTransport(apiKey: string): LlmTransport {
  const client = new Anthropic({ apiKey, maxRetries: 0 });
  return async (request, signal) => {
    const message = await client.messages.create(
      {
        model: request.model,
        max_tokens: request.maxTokens,
        system: request.system,
        messages: request.messages.map((m) => ({ role: m.role, content: m.content })),
        output_config: { effort: request.effort, format: { type: "json_schema", schema: request.schema } },
      },
      { signal, maxRetries: 0 },
    );
    const text = message.content
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("");
    return { text, stopReason: message.stop_reason, model: message.model };
  };
}

export interface LlmGeneratorOptions {
  readonly transport: LlmTransport;
  readonly model?: string;
  readonly effort?: LlmEffort;
  readonly attemptTimeoutMs?: number;
}

/** One instance per generation: it remembers its own draft so a repair can refer to it. */
export class LlmCampaignGenerator implements CampaignGenerator {
  readonly source = "LLM" as const;
  readonly model: string;
  private readonly effort: LlmEffort;
  private readonly attemptTimeoutMs: number;
  private readonly transport: LlmTransport;
  private conversation: LlmMessage[] = [];

  constructor(options: LlmGeneratorOptions) {
    this.transport = options.transport;
    this.model = options.model ?? DEFAULT_LLM_MODEL;
    this.effort = options.effort ?? DEFAULT_LLM_EFFORT;
    this.attemptTimeoutMs = options.attemptTimeoutMs ?? LLM_ATTEMPT_TIMEOUT_MS;
  }

  async *generate(input: GoalInput, signal: AbortSignal): AsyncIterable<GenerationFrame> {
    yield { kind: "progress", stage: "CLASSIFYING", message: "The Oracle listens to your words…" };
    this.conversation = [{ role: "user", content: draftMessage(input.goal) }];
    yield { kind: "progress", stage: "DRAFTING", message: "The Oracle's quill begins to move…" };
    yield* this.call(signal);
  }

  async *repair(_input: GoalInput, issues: readonly GateIssue[], signal: AbortSignal): AsyncIterable<GenerationFrame> {
    this.conversation.push({ role: "user", content: repairMessage(issueSummary(issues)) });
    yield* this.call(signal);
  }

  private async *call(outer: AbortSignal): AsyncIterable<GenerationFrame> {
    outer.throwIfAborted();
    const deadline = AbortSignal.timeout(this.attemptTimeoutMs);
    const signal = AbortSignal.any([outer, deadline]);
    let response: LlmResponse;
    try {
      response = await this.transport(
        {
          model: this.model,
          effort: this.effort,
          maxTokens: LLM_MAX_TOKENS,
          system: SYSTEM_PROMPT,
          messages: [...this.conversation],
          schema: CAMPAIGN_JSON_SCHEMA,
        },
        signal,
      );
    } catch (error) {
      if (deadline.aborted || (outer.aborted && outer.reason instanceof GenerationTimeoutError)) throw new GenerationTimeoutError();
      if (outer.aborted) throw outer.reason;
      // The status code is enough to diagnose; the body may echo the prompt.
      const status = error instanceof Anthropic.APIError ? ` (status ${String(error.status)})` : "";
      throw new ProviderError(`the provider request failed${status}`);
    }

    if (response.stopReason === "refusal") throw new ProviderError("the provider declined the request");
    if (response.stopReason === "max_tokens") throw new ProviderError("the provider's reply was cut off");
    if (response.text.length === 0) throw new ProviderError("the provider returned no text");
    if (response.text.length > LLM_MAX_REPLY_CHARS) throw new ProviderError("the provider's reply was too large");

    let raw: unknown;
    try {
      raw = JSON.parse(response.text);
    } catch {
      throw new ProviderError("the provider's reply was not valid JSON");
    }
    this.conversation.push({ role: "assistant", content: response.text });

    // Draft fragments for the parchment. Unvalidated, and labelled so downstream.
    const regions = (raw as { regions?: unknown }).regions;
    if (Array.isArray(regions)) {
      for (const region of regions.slice(0, 5)) {
        const title = (region as { title?: unknown } | null)?.title;
        if (typeof title === "string" && title.length <= 60 && safetyFlags(title).length === 0) yield { kind: "preview", text: title };
      }
    }
    yield { kind: "candidate", raw, model: response.model || this.model };
  }
}
