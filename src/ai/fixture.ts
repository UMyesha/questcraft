import ironboundCodex from "../../prisma/fixtures/campaigns/forge/ironbound-codex.json";
import type { CampaignGenerator, GenerationFrame, GoalInput } from "./generator";

/**
 * Seed and E2E only (docs/PLAN.md §O). Returns the same campaign whatever the
 * visitor typed, which is exactly why `collectEnvErrors` refuses it in a
 * production build that is not an E2E build. It still travels every gate: the
 * fixture is data like any other, not a trusted shortcut.
 */
export class FixtureCampaignGenerator implements CampaignGenerator {
  readonly source = "FIXTURE" as const;

  constructor(private readonly fixture: unknown = ironboundCodex) {}

  async *generate(_input: GoalInput, signal: AbortSignal): AsyncIterable<GenerationFrame> {
    yield { kind: "progress", stage: "CLASSIFYING", message: "The Guild Master consults the archive…" };
    signal.throwIfAborted();
    yield { kind: "progress", stage: "DRAFTING", message: "An archived decree is unrolled…" };
    // A structured clone, so nothing downstream can mutate the imported module.
    yield { kind: "candidate", raw: structuredClone(this.fixture), model: "fixture:ironbound-codex" };
  }
}
