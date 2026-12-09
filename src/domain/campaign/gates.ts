/**
 * Gates 2–4 of the campaign pipeline (docs/PLAN.md §O). Gate 1 — the strict
 * syntactic parse — runs at the input boundary in `src/ai/schema.ts`; by the
 * time a campaign reaches these functions it has the right SHAPE and nothing
 * else about it is trusted.
 *
 *  - Gate 2, **referential**: every key is unique and every reference resolves,
 *    and a quest may only require quests in its own or an earlier region.
 *  - Gate 3, **structural**: acyclic quest and skill graphs, exactly one boss
 *    per region placed last and requiring every chain's terminal quest, a
 *    startable first region, and a campaign that can actually be finished.
 *  - Gate 4, **quality and text safety**: specific objectives, varied titles,
 *    criteria that add something, and no control characters, URLs, markup or
 *    instruction-like text anywhere.
 *
 * Every issue says whether a deterministic repair exists. Quality and safety
 * issues never do: unsafe text is rejected, not laundered into an accepted
 * campaign.
 */
import { findCycle, type Edge } from "../graph/dag";
import {
  BOUNDS,
  MAX_QUESTS,
  locateQuests,
  prerequisitesOf,
  type CandidateCampaign,
  type GateIssue,
  type GateName,
  type LocatedQuest,
} from "./contract";
import { unachievable } from "./progression";
import {
  distinctWords,
  isPrefixVariant,
  meanPairwiseSimilarity,
  safetyFlags,
  trigramSimilarity,
} from "./text";

/* Thresholds, tuned on the authored templates and the bad fixtures. */
export const QUALITY = Object.freeze({
  /** An objective must name at least this many distinct meaningful words. */
  minObjectiveWords: 6,
  /** Mean pairwise trigram similarity of quest titles above this reads as "Basics 1/2/3". */
  maxMeanTitleSimilarity: 0.4,
  /** Any two titles closer than this are near-duplicates. */
  maxPairTitleSimilarity: 0.85,
  /** A criterion this similar to its objective merely restates it. */
  maxCriterionSimilarity: 0.8,
});

function issue(
  gate: GateName,
  code: string,
  path: string,
  message: string,
  repairable: boolean,
): GateIssue {
  return { gate, code, path, message, repairable };
}

/* ── Gate 2 — referential ──────────────────────────────────────────────── */

function duplicateKeys(
  entries: ReadonlyArray<{ key: string; path: string }>,
  kind: string,
): GateIssue[] {
  const seen = new Map<string, string>();
  const issues: GateIssue[] = [];
  for (const entry of entries) {
    const first = seen.get(entry.key);
    if (first === undefined) seen.set(entry.key, entry.path);
    else
      issues.push(
        issue("REFERENTIAL", "DUPLICATE_KEY", entry.path, `${kind} key "${entry.key}" is already used at ${first}`, true),
      );
  }
  return issues;
}

export function checkReferential(campaign: CandidateCampaign): GateIssue[] {
  const issues: GateIssue[] = [];
  const located = locateQuests(campaign);

  if (located.length > MAX_QUESTS) {
    issues.push(issue("REFERENTIAL", "TOO_MANY_QUESTS", "regions", `${located.length} quests exceeds ${MAX_QUESTS}`, false));
  }

  issues.push(
    ...duplicateKeys(campaign.skills.map((skill, index) => ({ key: skill.key, path: `skills[${index}]` })), "skill"),
    ...duplicateKeys(campaign.regions.map((region, index) => ({ key: region.key, path: `regions[${index}]` })), "region"),
    ...duplicateKeys(
      campaign.regions.flatMap((region, r) =>
        region.chains.map((chain, c) => ({ key: chain.key, path: `regions[${r}].chains[${c}]` })),
      ),
      "chain",
    ),
    ...duplicateKeys(located.map((entry) => ({ key: entry.quest.key, path: entry.path })), "quest"),
  );

  const skillKeys = new Set(campaign.skills.map((skill) => skill.key));
  campaign.skills.forEach((skill, index) => {
    skill.requires.forEach((required, r) => {
      const path = `skills[${index}].requires[${r}]`;
      if (required === skill.key) issues.push(issue("REFERENTIAL", "SELF_REFERENCE", path, `skill "${skill.key}" requires itself`, true));
      else if (!skillKeys.has(required))
        issues.push(issue("REFERENTIAL", "DANGLING_SKILL", path, `skill "${skill.key}" requires unknown skill "${required}"`, true));
    });
  });

  // First declaration wins for region membership, matching how a duplicate is repaired.
  const regionOf = new Map<string, number>();
  for (const entry of located) if (!regionOf.has(entry.quest.key)) regionOf.set(entry.quest.key, entry.regionIndex);

  for (const entry of located) {
    const { quest, path } = entry;
    quest.skillKeys.forEach((skillKey, s) => {
      if (!skillKeys.has(skillKey))
        issues.push(issue("REFERENTIAL", "DANGLING_SKILL", `${path}.skillKeys[${s}]`, `quest "${quest.key}" trains unknown skill "${skillKey}"`, true));
    });
    if (new Set(quest.skillKeys).size !== quest.skillKeys.length)
      issues.push(issue("REFERENTIAL", "DUPLICATE_EDGE", `${path}.skillKeys`, `quest "${quest.key}" lists a skill twice`, true));

    const listed = prerequisitesOf(quest);
    if (new Set(listed).size !== listed.length)
      issues.push(issue("REFERENTIAL", "DUPLICATE_EDGE", `${path}.requires`, `quest "${quest.key}" lists a prerequisite twice`, true));

    for (const [field, keys] of [["requires", quest.requires], ["requiresAnyOf", quest.requiresAnyOf]] as const) {
      keys.forEach((required, r) => {
        const edgePath = `${path}.${field}[${r}]`;
        const requiredRegion = regionOf.get(required);
        if (required === quest.key)
          issues.push(issue("REFERENTIAL", "SELF_REFERENCE", edgePath, `quest "${quest.key}" requires itself`, true));
        else if (requiredRegion === undefined)
          issues.push(issue("REFERENTIAL", "DANGLING_QUEST", edgePath, `quest "${quest.key}" requires unknown quest "${required}"`, true));
        else if (requiredRegion > entry.regionIndex)
          issues.push(
            issue("REFERENTIAL", "FORWARD_REGION", edgePath, `quest "${quest.key}" requires "${required}" from a later region`, true),
          );
      });
    }
  }
  return issues;
}

/* ── Gate 3 — structural ───────────────────────────────────────────────── */

export function questEdges(campaign: CandidateCampaign): Edge[] {
  return locateQuests(campaign).flatMap(({ quest }) =>
    prerequisitesOf(quest).map((from) => ({ from, to: quest.key })),
  );
}

export function skillEdges(campaign: CandidateCampaign): Edge[] {
  return campaign.skills.flatMap((skill) => skill.requires.map((from) => ({ from, to: skill.key })));
}

/** The quests a region's boss must require: the last non-boss quest of every chain. */
export function terminalQuestKeys(campaign: CandidateCampaign, regionIndex: number): string[] {
  const region = campaign.regions[regionIndex];
  if (!region) return [];
  return region.chains
    .map((chain) => [...chain.quests].reverse().find((quest) => quest.kind !== "BOSS")?.key)
    .filter((key): key is string => key !== undefined);
}

function structuralBosses(campaign: CandidateCampaign): GateIssue[] {
  const issues: GateIssue[] = [];
  campaign.regions.forEach((region, r) => {
    const located = region.chains.flatMap((chain, c) =>
      chain.quests.map((quest, q) => ({ quest, path: `regions[${r}].chains[${c}].quests[${q}]`, c, q })),
    );
    for (const { quest, path } of located) {
      if ((quest.kind === "BOSS") !== (quest.difficulty === "BOSS"))
        issues.push(issue("STRUCTURAL", "BOSS_MISMATCH", path, `quest "${quest.key}" has kind ${quest.kind} but difficulty ${quest.difficulty}`, true));
    }
    const bosses = located.filter(({ quest }) => quest.kind === "BOSS");
    if (bosses.length === 0) {
      issues.push(issue("STRUCTURAL", "BOSS_MISSING", `regions[${r}]`, `region "${region.key}" has no boss trial`, true));
      return;
    }
    if (bosses.length > 1) {
      issues.push(issue("STRUCTURAL", "BOSS_DUPLICATE", `regions[${r}]`, `region "${region.key}" has ${bosses.length} boss trials`, true));
      return;
    }
    const boss = bosses[0]!;
    const lastChain = region.chains.length - 1;
    if (boss.c !== lastChain || boss.q !== region.chains[lastChain]!.quests.length - 1) {
      issues.push(issue("STRUCTURAL", "BOSS_MISPLACED", boss.path, `boss "${boss.quest.key}" is not the region's final quest`, true));
      return;
    }
    const missing = terminalQuestKeys(campaign, r).filter((key) => !boss.quest.requires.includes(key));
    if (missing.length > 0)
      issues.push(
        issue("STRUCTURAL", "BOSS_UNGUARDED", `${boss.path}.requires`, `boss "${boss.quest.key}" does not require ${missing.join(", ")}`, true),
      );
  });
  return issues;
}

export function checkStructural(campaign: CandidateCampaign): GateIssue[] {
  const issues: GateIssue[] = [];
  const located = locateQuests(campaign);
  const questKeys = located.map((entry) => entry.quest.key);

  const questCycle = findCycle(questKeys, questEdges(campaign));
  if (questCycle)
    issues.push(issue("STRUCTURAL", "QUEST_CYCLE", "regions", `quests form a cycle: ${questCycle.join(" -> ")}`, true));
  const skillCycle = findCycle(campaign.skills.map((skill) => skill.key), skillEdges(campaign));
  if (skillCycle)
    issues.push(issue("STRUCTURAL", "SKILL_CYCLE", "skills", `skills form a cycle: ${skillCycle.join(" -> ")}`, true));

  issues.push(...structuralBosses(campaign));

  // A chain is a road: every quest after the first must stand on something.
  for (const entry of located) {
    if (entry.questIndex > 0 && prerequisitesOf(entry.quest).length === 0)
      issues.push(issue("STRUCTURAL", "ORPHAN", entry.path, `quest "${entry.quest.key}" has no prerequisite but is not first in its chain`, true));
  }

  const firstRegionRoots = located.filter(
    (entry) => entry.regionIndex === 0 && prerequisitesOf(entry.quest).length === 0,
  );
  if (firstRegionRoots.length === 0)
    issues.push(issue("STRUCTURAL", "NO_ROOT", "regions[0]", "no quest in the first region can be started", false));

  // Only meaningful once acyclic: a cycle is unachievable by definition and is
  // already reported (and repairable) above.
  if (!questCycle) {
    const stuck = unachievable(
      located.map(({ quest }) => ({
        key: quest.key,
        groups: [
          ...(quest.requires.length ? [{ requireCount: quest.requires.length, members: quest.requires }] : []),
          ...(quest.requiresAnyOf.length ? [{ requireCount: 1, members: quest.requiresAnyOf }] : []),
        ],
      })),
    );
    if (stuck.length > 0)
      issues.push(issue("STRUCTURAL", "UNACHIEVABLE", "regions", `these quests can never be completed: ${stuck.join(", ")}`, false));
  }
  return issues;
}

/* ── Gate 4 — quality and text safety ──────────────────────────────────── */

function textFields(campaign: CandidateCampaign): Array<{ path: string; text: string }> {
  const fields: Array<{ path: string; text: string }> = [
    { path: "title", text: campaign.title },
    { path: "premise", text: campaign.premise },
    { path: "goalRestatement", text: campaign.goalRestatement },
  ];
  campaign.skills.forEach((skill, s) =>
    fields.push({ path: `skills[${s}].name`, text: skill.name }, { path: `skills[${s}].description`, text: skill.description }),
  );
  campaign.regions.forEach((region, r) => {
    fields.push({ path: `regions[${r}].title`, text: region.title }, { path: `regions[${r}].description`, text: region.description });
    region.chains.forEach((chain, c) => {
      const chainPath = `regions[${r}].chains[${c}]`;
      fields.push({ path: `${chainPath}.title`, text: chain.title }, { path: `${chainPath}.premise`, text: chain.premise });
      chain.quests.forEach((quest, q) => {
        const path = `${chainPath}.quests[${q}]`;
        fields.push(
          { path: `${path}.title`, text: quest.title },
          { path: `${path}.flavorText`, text: quest.flavorText },
          { path: `${path}.objective`, text: quest.objective },
          ...quest.acceptanceCriteria.map((text, i) => ({ path: `${path}.acceptanceCriteria[${i}]`, text })),
        );
      });
    });
  });
  return fields;
}

function qualityOfQuests(located: readonly LocatedQuest[]): GateIssue[] {
  const issues: GateIssue[] = [];
  for (const { quest, path } of located) {
    if (distinctWords(quest.objective).size < QUALITY.minObjectiveWords)
      issues.push(issue("QUALITY", "VAGUE_OBJECTIVE", `${path}.objective`, `quest "${quest.key}" has an objective too vague to act on`, false));
    quest.acceptanceCriteria.forEach((criterion, i) => {
      if (trigramSimilarity(criterion, quest.objective) > QUALITY.maxCriterionSimilarity)
        issues.push(issue("QUALITY", "CRITERION_RESTATES", `${path}.acceptanceCriteria[${i}]`, `a criterion of "${quest.key}" only restates its objective`, false));
    });
  }

  for (let i = 0; i < located.length; i++) {
    for (let j = i + 1; j < located.length; j++) {
      const a = located[i]!;
      const b = located[j]!;
      if (isPrefixVariant(a.quest.objective, b.quest.objective))
        issues.push(issue("QUALITY", "OBJECTIVE_VARIANT", `${b.path}.objective`, `"${b.quest.key}" repeats the objective of "${a.quest.key}"`, false));
      if (trigramSimilarity(a.quest.title, b.quest.title) > QUALITY.maxPairTitleSimilarity)
        issues.push(issue("QUALITY", "TITLE_DUPLICATE", `${b.path}.title`, `"${b.quest.title}" is nearly identical to "${a.quest.title}"`, false));
    }
  }

  const titles = located.map((entry) => entry.quest.title);
  const mean = meanPairwiseSimilarity(titles);
  if (mean > QUALITY.maxMeanTitleSimilarity)
    issues.push(issue("QUALITY", "TITLES_REPETITIVE", "regions", `quest titles are too alike (mean similarity ${mean.toFixed(2)})`, false));
  return issues;
}

export function checkQuality(campaign: CandidateCampaign): GateIssue[] {
  const issues: GateIssue[] = [];
  for (const field of textFields(campaign)) {
    const flags = safetyFlags(field.text);
    if (flags.length > 0)
      issues.push(issue("QUALITY", "UNSAFE_TEXT", field.path, `text flagged as ${flags.join(", ")}`, false));
  }
  issues.push(...qualityOfQuests(locateQuests(campaign)));
  return issues;
}

/** Gates 2–4 in order. Later gates still run, so one pass reports everything. */
export function runDomainGates(campaign: CandidateCampaign): GateIssue[] {
  return [...checkReferential(campaign), ...checkStructural(campaign), ...checkQuality(campaign)];
}

/** Bounds a repair must respect; exported so repair and tests share them. */
export const REPAIR_LIMITS = { requires: BOUNDS.requires.max, questsPerChain: BOUNDS.questsPerChain.max } as const;
