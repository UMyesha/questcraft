/**
 * The single validation pipeline every provider's output travels.
 *
 *   raw → Gate 1 (strict parse, safe truncation)
 *       → Gates 2–4 with bounded deterministic repair
 *       → `ingestCampaign` (engine values, region gating)
 *       → `validateWriteModel` (the result is re-proved, not assumed)
 *
 * There is no other way to obtain a `CampaignWriteModel` outside tests. Template,
 * fixture and model output all come through here; none of them can reach
 * persistence by any other road.
 */
import type { GateIssue, RepairNote } from "@/domain/campaign/contract";
import { ingestCampaign, validateWriteModel, type CampaignWriteModel } from "@/domain/campaign/ingest";
import { describeRepairs, validateAndRepair } from "@/domain/campaign/repair";
import { parseCandidate } from "./schema";

export type ValidationOutcome =
  | {
      readonly ok: true;
      readonly model: CampaignWriteModel;
      readonly notes: readonly RepairNote[];
      /** The in-world sentence for any repairs, or null when none were needed. */
      readonly diagnostic: string | null;
    }
  | { readonly ok: false; readonly issues: readonly GateIssue[]; readonly notes: readonly RepairNote[] };

export function validateCampaign(raw: unknown): ValidationOutcome {
  const parsed = parseCandidate(raw);
  if (!parsed.ok) return { ok: false, issues: parsed.issues, notes: [] };

  const repaired = validateAndRepair(parsed.campaign);
  const notes = [...parsed.notes, ...repaired.notes];
  if (!repaired.ok) return { ok: false, issues: repaired.issues, notes };

  // A repaired campaign is re-proved from the top: Gate 1 again (a synthesised
  // trial or a moved quest must still fit every bound), strictly — no second
  // truncation is allowed to paper over what repair produced.
  if (repaired.notes.length > 0) {
    const reparsed = parseCandidate(repaired.campaign);
    if (!reparsed.ok || reparsed.notes.length > 0)
      return { ok: false, issues: reparsed.ok ? [{ gate: "SYNTACTIC", code: "REPAIR_OUT_OF_BOUNDS", path: "(root)", message: "repair produced text outside the contract bounds", repairable: false }] : reparsed.issues, notes };
  }

  const model = ingestCampaign(repaired.campaign);
  const after = validateWriteModel(model);
  /* c8 ignore next -- ingestion is proved never to break a valid campaign; this is the tripwire */
  if (after.length > 0) return { ok: false, issues: after, notes };
  return { ok: true, model, notes, diagnostic: describeRepairs(notes) };
}

/** Issue lines safe to show a model in a repair request: paths and codes, no echoed content. */
export function issueSummary(issues: readonly GateIssue[], limit = 20): string[] {
  return issues.slice(0, limit).map((found) => `${found.gate} ${found.code} at ${found.path}`);
}
