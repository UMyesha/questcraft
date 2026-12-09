import type { GenerationFrame, CampaignGenerator, GoalInput } from "./generator";
import { BLUEPRINTS, classifyGoal, toContract } from "./templates";

/**
 * The production default: eight hand-authored archetypes chosen by a
 * deterministic classifier over the visitor's own words. No network, no key,
 * no randomness — the same ambition always forges the same campaign.
 */
export class TemplateCampaignGenerator implements CampaignGenerator {
  readonly source = "TEMPLATE" as const;

  async *generate(input: GoalInput, signal: AbortSignal): AsyncIterable<GenerationFrame> {
    yield { kind: "progress", stage: "CLASSIFYING", message: "The Guild Master studies your words…" };
    const { archetype, subject } = classifyGoal(input.goal);
    signal.throwIfAborted();
    const blueprint = BLUEPRINTS[archetype](subject);
    yield { kind: "progress", stage: "DRAFTING", message: "The parchment unfurls…" };
    for (const region of blueprint.regions) {
      signal.throwIfAborted();
      yield { kind: "preview", text: region.title };
    }
    yield { kind: "candidate", raw: toContract(blueprint), model: `template:${archetype}` };
  }
}
