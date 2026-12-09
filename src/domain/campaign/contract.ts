/**
 * The structured campaign contract (docs/PLAN.md §O), as plain data.
 *
 * This is the shape every generator — template, fixture or LLM — must produce.
 * Gate 1 (syntactic) is a Zod schema at the input boundary in `src/ai/schema.ts`,
 * because src/domain imports no packages; the bounds it enforces live HERE, so
 * the schema and the pure gates read the same numbers.
 *
 * Three load-bearing properties, unchanged from the frozen plan:
 *  1. **No progression numbers.** No XP, no level, no unlock threshold, no
 *     coordinates, no ids, no asset paths. The only number is cosmetic
 *     (`estimatedMinutes`). It is type-impossible for generated content to
 *     influence progression.
 *  2. **Closed enums** on everything that resolves to art (`biome`).
 *  3. **Unknown fields are rejected**, never silently dropped (Gate 1 is strict).
 */
import type { QuestDifficulty, QuestKind } from "../types";

export const BIOMES = ["MEADOW", "FOREST", "MOUNTAIN", "COAST", "RUINS", "CITADEL"] as const;
export type Biome = (typeof BIOMES)[number];

/** Engine-owned: a biome resolves to a tileset key. Generated content never names art. */
export const MAP_KEY_BY_BIOME: Readonly<Record<Biome, string>> = Object.freeze({
  MEADOW: "meadow",
  FOREST: "forest",
  MOUNTAIN: "mountain",
  COAST: "coast",
  RUINS: "ruins",
  CITADEL: "citadel",
});

/** A stable slug, used for edges AND layout tie-breaks. */
export const KEY_PATTERN = /^[a-z0-9][a-z0-9-]{2,47}$/;

export interface TextBound {
  readonly min: number;
  readonly max: number;
}

/** Every bound in the contract. Gate 1 enforces these; repair truncates to them. */
export const BOUNDS = Object.freeze({
  goal: { min: 8, max: 280 },
  campaignTitle: { min: 4, max: 80 },
  premise: { min: 40, max: 600 },
  goalRestatement: { min: 10, max: 200 },
  skills: { min: 3, max: 12 },
  skillName: { min: 3, max: 40 },
  skillDescription: { min: 10, max: 160 },
  skillRequires: { min: 0, max: 3 },
  regions: { min: 2, max: 5 },
  regionTitle: { min: 4, max: 60 },
  regionDescription: { min: 15, max: 240 },
  chainsPerRegion: { min: 1, max: 3 },
  chainTitle: { min: 4, max: 60 },
  chainPremise: { min: 10, max: 200 },
  questsPerChain: { min: 2, max: 8 },
  questTitle: { min: 4, max: 60 },
  flavorText: { min: 15, max: 240 },
  objective: { min: 15, max: 300 },
  criteria: { min: 1, max: 5 },
  criterion: { min: 5, max: 140 },
  estimatedMinutes: { min: 5, max: 480 },
  questSkills: { min: 1, max: 3 },
  requires: { min: 0, max: 4 },
  requiresAnyOf: { min: 0, max: 4 },
} satisfies Record<string, TextBound>);

/** 5 regions × 3 chains × 8 quests. Cardinality makes it unreachable; asserted anyway. */
export const MAX_QUESTS = 120;

export interface CandidateQuest {
  readonly key: string;
  readonly title: string;
  readonly flavorText: string;
  readonly objective: string;
  readonly acceptanceCriteria: readonly string[];
  readonly difficulty: QuestDifficulty;
  readonly kind: QuestKind;
  /** DISPLAY ONLY — never feeds progression. */
  readonly estimatedMinutes: number;
  readonly skillKeys: readonly string[];
  /** AND group: every listed quest. */
  readonly requires: readonly string[];
  /** OR group: any one listed quest. */
  readonly requiresAnyOf: readonly string[];
}

export interface CandidateChain {
  readonly key: string;
  readonly title: string;
  readonly premise: string;
  readonly quests: readonly CandidateQuest[];
}

export interface CandidateRegion {
  readonly key: string;
  readonly title: string;
  readonly description: string;
  readonly biome: Biome;
  readonly chains: readonly CandidateChain[];
}

export interface CandidateSkill {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  readonly requires: readonly string[];
}

/** A campaign that has passed Gate 1. Nothing about it is trusted beyond its shape. */
export interface CandidateCampaign {
  readonly title: string;
  readonly premise: string;
  readonly goalRestatement: string;
  readonly skills: readonly CandidateSkill[];
  readonly regions: readonly CandidateRegion[];
}

export type GateName = "SYNTACTIC" | "REFERENTIAL" | "STRUCTURAL" | "QUALITY";

/** One finding. `path` is a dotted location a human (or an LLM repair prompt) can follow. */
export interface GateIssue {
  readonly gate: GateName;
  readonly code: string;
  readonly path: string;
  readonly message: string;
  /** True when a deterministic repair exists for it. */
  readonly repairable: boolean;
}

/** What a repair changed, recorded rather than swallowed. */
export interface RepairNote {
  readonly code: string;
  readonly path: string;
  readonly message: string;
}

/** Every quest with its position, in declaration order. */
export interface LocatedQuest {
  readonly quest: CandidateQuest;
  readonly regionIndex: number;
  readonly chainIndex: number;
  readonly questIndex: number;
  readonly path: string;
}

export function locateQuests(campaign: CandidateCampaign): LocatedQuest[] {
  const located: LocatedQuest[] = [];
  campaign.regions.forEach((region, regionIndex) =>
    region.chains.forEach((chain, chainIndex) =>
      chain.quests.forEach((quest, questIndex) =>
        located.push({
          quest,
          regionIndex,
          chainIndex,
          questIndex,
          path: `regions[${regionIndex}].chains[${chainIndex}].quests[${questIndex}]`,
        }),
      ),
    ),
  );
  return located;
}

/** All prerequisite keys a quest names, AND then OR, in declaration order. */
export function prerequisitesOf(quest: CandidateQuest): string[] {
  return [...quest.requires, ...quest.requiresAnyOf];
}
