/**
 * Gate 1 — the strict syntactic parse at the input boundary.
 *
 * Everything a generator returns (template, fixture or model) is `unknown`
 * until it passes this schema. Every object is `.strict()`: an unknown field —
 * `xpReward`, `gridX`, `id`, `asset`, anything — is a REJECTION, not a silently
 * dropped key, because a model that invents progression fields has misread the
 * contract and its other fields deserve no benefit of the doubt.
 *
 * The bounds are read from `src/domain/campaign/contract.ts` so this schema and
 * the pure gates can never disagree. Zod lives here, not in `src/domain`, which
 * imports no packages.
 *
 * The one repair Gate 1 performs: a string that is merely TOO LONG, and raises
 * no safety flag, is cut at a word boundary and recorded. Anything else that
 * fails the parse is rejected.
 */
import { z } from "zod";
import {
  BIOMES,
  BOUNDS,
  KEY_PATTERN,
  type CandidateCampaign,
  type GateIssue,
  type RepairNote,
  type TextBound,
} from "@/domain/campaign/contract";
import { safetyFlags, truncateAtWordBoundary } from "@/domain/campaign/text";
import { QUEST_DIFFICULTIES, QUEST_KINDS } from "@/domain/types";

const text = (bound: TextBound) => z.string().min(bound.min).max(bound.max);
const key = z.string().regex(KEY_PATTERN, "must be a lowercase slug of 3–48 letters, digits or hyphens");
const keys = (bound: TextBound) => z.array(key).min(bound.min).max(bound.max);

export const questSchema = z
  .object({
    key,
    title: text(BOUNDS.questTitle),
    flavorText: text(BOUNDS.flavorText),
    objective: text(BOUNDS.objective),
    acceptanceCriteria: z.array(text(BOUNDS.criterion)).min(BOUNDS.criteria.min).max(BOUNDS.criteria.max),
    difficulty: z.enum(QUEST_DIFFICULTIES),
    kind: z.enum(QUEST_KINDS),
    estimatedMinutes: z.number().int().min(BOUNDS.estimatedMinutes.min).max(BOUNDS.estimatedMinutes.max),
    skillKeys: keys(BOUNDS.questSkills),
    requires: keys(BOUNDS.requires),
    requiresAnyOf: keys(BOUNDS.requiresAnyOf),
  })
  .strict();

export const chainSchema = z
  .object({
    key,
    title: text(BOUNDS.chainTitle),
    premise: text(BOUNDS.chainPremise),
    quests: z.array(questSchema).min(BOUNDS.questsPerChain.min).max(BOUNDS.questsPerChain.max),
  })
  .strict();

export const regionSchema = z
  .object({
    key,
    title: text(BOUNDS.regionTitle),
    description: text(BOUNDS.regionDescription),
    biome: z.enum(BIOMES),
    chains: z.array(chainSchema).min(BOUNDS.chainsPerRegion.min).max(BOUNDS.chainsPerRegion.max),
  })
  .strict();

export const skillSchema = z
  .object({
    key,
    name: text(BOUNDS.skillName),
    description: text(BOUNDS.skillDescription),
    requires: keys(BOUNDS.skillRequires),
  })
  .strict();

export const campaignSchema = z
  .object({
    title: text(BOUNDS.campaignTitle),
    premise: text(BOUNDS.premise),
    goalRestatement: text(BOUNDS.goalRestatement),
    skills: z.array(skillSchema).min(BOUNDS.skills.min).max(BOUNDS.skills.max),
    regions: z.array(regionSchema).min(BOUNDS.regions.min).max(BOUNDS.regions.max),
  })
  .strict();

/** The visitor's ambition, as typed. Untrusted; bounded; never interpreted. */
export const goalSchema = z
  .string()
  .transform((value) => value.replace(/\s+/g, " ").trim())
  .pipe(z.string().min(BOUNDS.goal.min).max(BOUNDS.goal.max));

export type SyntacticOutcome =
  | { readonly ok: true; readonly campaign: CandidateCampaign; readonly notes: readonly RepairNote[] }
  | { readonly ok: false; readonly issues: readonly GateIssue[] };

function pathOf(path: ReadonlyArray<string | number>): string {
  return path.reduce<string>(
    (acc, part) => (typeof part === "number" ? `${acc}[${part}]` : acc ? `${acc}.${part}` : part),
    "",
  );
}

function toIssues(error: z.ZodError): GateIssue[] {
  return error.issues.slice(0, 50).map((found) => ({
    gate: "SYNTACTIC",
    code: found.code === "unrecognized_keys" ? "UNKNOWN_FIELD" : `SCHEMA_${found.code.toUpperCase()}`,
    path: pathOf(found.path) || "(root)",
    message: found.message,
    repairable: false,
  }));
}

/** Only an over-long string that is otherwise clean may be cut. */
function isTruncatable(found: z.ZodIssue): found is z.ZodIssue & { code: "too_big"; maximum: number } {
  return found.code === "too_big" && found.type === "string" && typeof found.maximum === "number";
}

function lookup(root: unknown, path: ReadonlyArray<string | number>): { parent: Record<string | number, unknown>; leaf: string | number } | null {
  let node: unknown = root;
  for (let index = 0; index < path.length - 1; index++) {
    if (node === null || typeof node !== "object") return null;
    node = (node as Record<string | number, unknown>)[path[index] as string | number];
  }
  if (node === null || typeof node !== "object" || path.length === 0) return null;
  return { parent: node as Record<string | number, unknown>, leaf: path[path.length - 1] as string | number };
}

/**
 * Gate 1. Parses strictly; if the ONLY failures are over-long strings that
 * raise no safety flag, cuts them at a word boundary, records each cut, and
 * parses again. Never more than once.
 */
export function parseCandidate(raw: unknown): SyntacticOutcome {
  const first = campaignSchema.safeParse(raw);
  if (first.success) return { ok: true, campaign: first.data, notes: [] };
  if (!first.error.issues.every(isTruncatable)) return { ok: false, issues: toIssues(first.error) };

  const copy: unknown = structuredClone(raw);
  const notes: RepairNote[] = [];
  for (const found of first.error.issues) {
    if (!isTruncatable(found)) continue;
    const slot = lookup(copy, found.path);
    const value = slot?.parent[slot.leaf];
    // Unsafe text is never trimmed into acceptance: reject it whole.
    if (!slot || typeof value !== "string" || safetyFlags(value).length > 0) return { ok: false, issues: toIssues(first.error) };
    slot.parent[slot.leaf] = truncateAtWordBoundary(value, found.maximum);
    const path = pathOf(found.path);
    notes.push({ code: "TEXT_TRUNCATED", path, message: `${path} was cut to ${found.maximum} characters` });
  }
  const second = campaignSchema.safeParse(copy);
  if (!second.success) return { ok: false, issues: toIssues(second.error) };
  return { ok: true, campaign: second.data, notes };
}
