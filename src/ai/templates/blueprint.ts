/**
 * The authoring format for template archetypes.
 *
 * A blueprint is written once per archetype, as a function of the visitor's
 * extracted subject, and converted here into the SAME raw contract shape an LLM
 * would return. It then travels the same pipeline: Gate 1 parse, Gates 2–4,
 * repair, `ingestCampaign`. Templates get no shortcut — "the quality gates
 * apply to template output too" is enforced, not hoped for.
 *
 * Shape (every archetype): three regions —
 *   I   one chain of three quests and the region's trial;
 *   II  two chains of two quests, the second closed by the trial;
 *   III one chain of three quests and the final trial.
 * Thirteen quests, four skills. Trials require every chain's last quest.
 */
import type { Biome } from "@/domain/campaign/contract";
import type { QuestDifficulty } from "@/domain/types";

export interface QuestSpec {
  readonly key: string;
  readonly title: string;
  readonly flavor: string;
  readonly objective: string;
  readonly criteria: readonly string[];
  readonly difficulty: Exclude<QuestDifficulty, "BOSS">;
  readonly minutes: number;
  readonly skills: readonly string[];
  readonly anyOf?: readonly string[];
}

export interface TrialSpec {
  readonly key: string;
  readonly title: string;
  readonly flavor: string;
  readonly objective: string;
  readonly criteria: readonly string[];
  readonly minutes: number;
  readonly skills: readonly string[];
}

export interface ChainSpec {
  readonly key: string;
  readonly title: string;
  readonly premise: string;
  readonly quests: readonly QuestSpec[];
}

export interface RegionSpec {
  readonly key: string;
  readonly title: string;
  readonly description: string;
  readonly biome: Biome;
  readonly chains: readonly ChainSpec[];
  readonly trial: TrialSpec;
}

export interface SkillSpec {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  readonly requires?: readonly string[];
}

export interface Blueprint {
  readonly title: string;
  readonly premise: string;
  readonly goalRestatement: string;
  readonly skills: readonly SkillSpec[];
  readonly regions: readonly RegionSpec[];
}

/**
 * Converts a blueprint into the raw contract shape. Each quest after the first
 * in its chain requires the one before it; a region's trial closes its last
 * chain and requires the final quest of every chain. Nothing here assigns XP,
 * ranks or coordinates — the engine does that at ingestion.
 */
export function toContract(blueprint: Blueprint): unknown {
  return {
    title: blueprint.title,
    premise: blueprint.premise,
    goalRestatement: blueprint.goalRestatement,
    skills: blueprint.skills.map((skill) => ({
      key: skill.key,
      name: skill.name,
      description: skill.description,
      requires: [...(skill.requires ?? [])],
    })),
    regions: blueprint.regions.map((region) => {
      const terminals = region.chains.map((chain) => (chain.quests[chain.quests.length - 1] as QuestSpec).key);
      return {
        key: region.key,
        title: region.title,
        description: region.description,
        biome: region.biome,
        chains: region.chains.map((chain, c) => {
          const quests: unknown[] = chain.quests.map((quest, q) => ({
            key: quest.key,
            title: quest.title,
            flavorText: quest.flavor,
            objective: quest.objective,
            acceptanceCriteria: [...quest.criteria],
            difficulty: quest.difficulty,
            kind: "STANDARD",
            estimatedMinutes: quest.minutes,
            skillKeys: [...quest.skills],
            requires: q === 0 ? [] : [(chain.quests[q - 1] as QuestSpec).key],
            requiresAnyOf: [...(quest.anyOf ?? [])],
          }));
          if (c === region.chains.length - 1) {
            quests.push({
              key: region.trial.key,
              title: region.trial.title,
              flavorText: region.trial.flavor,
              objective: region.trial.objective,
              acceptanceCriteria: [...region.trial.criteria],
              difficulty: "BOSS",
              kind: "BOSS",
              estimatedMinutes: region.trial.minutes,
              skillKeys: [...region.trial.skills],
              requires: terminals,
              requiresAnyOf: [],
            });
          }
          return { key: chain.key, title: chain.title, premise: chain.premise, quests };
        }),
      };
    }),
  };
}
