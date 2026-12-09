import { LLM_EFFORTS, resolveCampaignGenerator, type EnvSource } from "@/lib/env";
import { FixtureCampaignGenerator } from "./fixture";
import type { CampaignGenerator } from "./generator";
import { DEFAULT_LLM_EFFORT, DEFAULT_LLM_MODEL, LlmCampaignGenerator, anthropicTransport, type LlmEffort, type LlmTransport } from "./llm";
import { TemplateCampaignGenerator } from "./template";

export interface ForgeProviders {
  readonly primary: CampaignGenerator;
  /** The template, whenever the primary is something else. */
  readonly fallback?: CampaignGenerator;
}

/**
 * Chooses providers for ONE generation from `CAMPAIGN_GENERATOR` (default
 * `template`). Fresh instances each time: the LLM generator holds its own
 * conversation for a possible repair. An `llm` configuration without a key —
 * which startup validation reports — degrades to the template rather
 * than failing a visitor's request.
 */
export function createForgeProviders(env: EnvSource, transport?: LlmTransport): ForgeProviders {
  const template = new TemplateCampaignGenerator();
  const kind = resolveCampaignGenerator(env);
  // Defence in depth for the startup check: a fixture never serves a public production build.
  const fixtureAllowed = env.NODE_ENV !== "production" || env.NEXT_PUBLIC_E2E === "1";
  if (kind === "fixture") return fixtureAllowed ? { primary: new FixtureCampaignGenerator(), fallback: template } : { primary: template };
  if (kind === "llm") {
    const key = env.ANTHROPIC_API_KEY?.trim();
    if (!key && !transport) return { primary: template };
    const effort = (LLM_EFFORTS as readonly string[]).includes(env.CAMPAIGN_LLM_EFFORT ?? "")
      ? (env.CAMPAIGN_LLM_EFFORT as LlmEffort)
      : DEFAULT_LLM_EFFORT;
    const model = env.CAMPAIGN_LLM_MODEL?.trim() || DEFAULT_LLM_MODEL;
    return {
      primary: new LlmCampaignGenerator({ transport: transport ?? anthropicTransport(key as string), model, effort }),
      fallback: template,
    };
  }
  return { primary: template };
}
