/**
 * Deterministic repair — the step between "a generator produced this" and "the
 * engine will accept it".
 *
 * Rules the implementation holds itself to:
 *
 *  - **Deterministic.** Same input, same output, same notes. No randomness, no
 *    clock, no network; an LLM retry is a separate, later, bounded step.
 *  - **Bounded.** At most `MAX_REPAIR_PASSES` passes, and every loop inside a
 *    pass is bounded by the number of entities it walks.
 *  - **Recorded.** Every change is a `RepairNote`; nothing is mutated silently.
 *  - **Referentially consistent.** Keys are renamed, never re-pointed; an edge
 *    is only ever dropped when it pointed at nothing, at itself, at a later
 *    region, or closed a cycle — none of which is a real progression gate.
 *  - **Additive about gates.** Missing boss requirements and orphaned chain
 *    steps are fixed by ADDING prerequisites, never by removing them.
 *  - **Never launders content.** Quality and text-safety findings are not
 *    repairable; a campaign that has them is rejected.
 *
 * The result must then pass every gate again, Gate 1 included.
 */
import { findCycle } from "../graph/dag";
import type { QuestDifficulty, QuestKind } from "../types";
import {
  BOUNDS,
  KEY_PATTERN,
  type Biome,
  type CandidateCampaign,
  type GateIssue,
  type RepairNote,
} from "./contract";
import { runDomainGates, terminalQuestKeys } from "./gates";
import { truncateAtWordBoundary } from "./text";

export const MAX_REPAIR_PASSES = 3;

interface WQuest {
  key: string;
  title: string;
  flavorText: string;
  objective: string;
  acceptanceCriteria: string[];
  difficulty: QuestDifficulty;
  kind: QuestKind;
  estimatedMinutes: number;
  skillKeys: string[];
  requires: string[];
  requiresAnyOf: string[];
}
interface WChain {
  key: string;
  title: string;
  premise: string;
  quests: WQuest[];
}
interface WRegion {
  key: string;
  title: string;
  description: string;
  biome: Biome;
  chains: WChain[];
}
interface WSkill {
  key: string;
  name: string;
  description: string;
  requires: string[];
}
interface WCampaign {
  title: string;
  premise: string;
  goalRestatement: string;
  skills: WSkill[];
  regions: WRegion[];
}

function clone(campaign: CandidateCampaign): WCampaign {
  return {
    title: campaign.title,
    premise: campaign.premise,
    goalRestatement: campaign.goalRestatement,
    skills: campaign.skills.map((skill) => ({ ...skill, requires: [...skill.requires] })),
    regions: campaign.regions.map((region) => ({
      ...region,
      chains: region.chains.map((chain) => ({
        ...chain,
        quests: chain.quests.map((quest) => ({
          ...quest,
          acceptanceCriteria: [...quest.acceptanceCriteria],
          skillKeys: [...quest.skillKeys],
          requires: [...quest.requires],
          requiresAnyOf: [...quest.requiresAnyOf],
        })),
      })),
    })),
  };
}

function allQuests(campaign: WCampaign): Array<{ quest: WQuest; r: number; c: number; q: number; path: string }> {
  return campaign.regions.flatMap((region, r) =>
    region.chains.flatMap((chain, c) =>
      chain.quests.map((quest, q) => ({ quest, r, c, q, path: `regions[${r}].chains[${c}].quests[${q}]` })),
    ),
  );
}

/** A fresh key based on `base`, still matching the key pattern. */
function uniqueKey(base: string, taken: Set<string>): string {
  const stem = base.slice(0, 44).replace(/-+$/, "") || "key";
  for (let n = 2; n < 1000; n++) {
    const candidate = `${stem}-${n}`;
    if (!taken.has(candidate) && KEY_PATTERN.test(candidate)) return candidate;
  }
  /* c8 ignore next */
  throw new Error("could not mint a unique key");
}

class Repairer {
  readonly notes: RepairNote[] = [];
  constructor(readonly campaign: WCampaign) {}

  private note(code: string, path: string, message: string): void {
    this.notes.push({ code, path, message });
  }

  /** Later duplicates are renamed; references keep resolving to the first. */
  renameDuplicates(): void {
    const rename = (entries: Array<{ key: string; path: string; set: (key: string) => void }>, kind: string) => {
      const taken = new Set(entries.map((entry) => entry.key));
      const seen = new Set<string>();
      for (const entry of entries) {
        if (!seen.has(entry.key)) {
          seen.add(entry.key);
          continue;
        }
        const fresh = uniqueKey(entry.key, taken);
        taken.add(fresh);
        seen.add(fresh);
        this.note("RENAMED_DUPLICATE", entry.path, `a second ${kind} named "${entry.key}" became "${fresh}"`);
        entry.set(fresh);
      }
    };
    const { campaign } = this;
    rename(campaign.skills.map((skill, i) => ({ key: skill.key, path: `skills[${i}]`, set: (k) => (skill.key = k) })), "skill");
    rename(campaign.regions.map((region, i) => ({ key: region.key, path: `regions[${i}]`, set: (k) => (region.key = k) })), "region");
    rename(
      campaign.regions.flatMap((region, r) =>
        region.chains.map((chain, c) => ({ key: chain.key, path: `regions[${r}].chains[${c}]`, set: (k: string) => (chain.key = k) })),
      ),
      "chain",
    );
    rename(allQuests(campaign).map(({ quest, path }) => ({ key: quest.key, path, set: (k) => (quest.key = k) })), "quest");
  }

  /** Drops edges that point at nothing, at the quest itself, or at a later region; dedupes. */
  pruneQuestEdges(): void {
    const located = allQuests(this.campaign);
    const regionOf = new Map<string, number>();
    for (const { quest, r } of located) if (!regionOf.has(quest.key)) regionOf.set(quest.key, r);

    for (const { quest, r, path } of located) {
      const keep = (field: "requires" | "requiresAnyOf", seen: Set<string>) => {
        const kept: string[] = [];
        for (const key of quest[field]) {
          const region = regionOf.get(key);
          let reason: string | null = null;
          if (key === quest.key) reason = "required itself";
          else if (region === undefined) reason = `required an unknown quest "${key}"`;
          else if (region > r) reason = `required "${key}" from a later region`;
          else if (seen.has(key)) reason = `listed "${key}" twice`;
          if (reason) {
            this.note("DROPPED_EDGE", `${path}.${field}`, `"${quest.key}" ${reason}; that requirement was struck`);
            continue;
          }
          seen.add(key);
          kept.push(key);
        }
        quest[field] = kept;
      };
      const seen = new Set<string>();
      keep("requires", seen);
      keep("requiresAnyOf", seen);
    }
  }

  pruneSkillReferences(): void {
    const { campaign } = this;
    const known = new Set(campaign.skills.map((skill) => skill.key));
    const fallback = campaign.skills[0]?.key;
    for (const { quest, path } of allQuests(campaign)) {
      const kept = [...new Set(quest.skillKeys.filter((key) => known.has(key)))];
      if (kept.length === quest.skillKeys.length) continue;
      if (kept.length === 0 && fallback) kept.push(fallback);
      this.note("DROPPED_SKILL", `${path}.skillKeys`, `"${quest.key}" named a skill the campaign does not teach; now trains ${kept.join(", ")}`);
      quest.skillKeys = kept;
    }
    campaign.skills.forEach((skill, i) => {
      const kept = [...new Set(skill.requires.filter((key) => known.has(key) && key !== skill.key))];
      if (kept.length === skill.requires.length) return;
      this.note("DROPPED_SKILL", `skills[${i}].requires`, `skill "${skill.key}" required a skill that does not exist`);
      skill.requires = kept;
    });
  }

  /** Breaks cycles by dropping the back-edge depth-first search found. */
  breakQuestCycles(): void {
    const located = allQuests(this.campaign);
    const byKey = new Map(located.map((entry) => [entry.quest.key, entry]));
    const keys = located.map((entry) => entry.quest.key);
    for (let guard = 0; guard <= located.length * 8; guard++) {
      const edges = located.flatMap(({ quest }) => [...quest.requires, ...quest.requiresAnyOf].map((from) => ({ from, to: quest.key })));
      const cycle = findCycle(keys, edges);
      if (!cycle) return;
      const from = cycle[cycle.length - 2] as string;
      const to = cycle[cycle.length - 1] as string;
      const target = byKey.get(to) as (typeof located)[number];
      target.quest.requires = target.quest.requires.filter((key) => key !== from);
      target.quest.requiresAnyOf = target.quest.requiresAnyOf.filter((key) => key !== from);
      this.note("BROKE_CYCLE", target.path, `conflicting decrees: "${to}" and "${from}" each waited on the other; "${to}" no longer waits on "${from}"`);
    }
  }

  breakSkillCycles(): void {
    const { skills } = this.campaign;
    const keys = skills.map((skill) => skill.key);
    for (let guard = 0; guard <= skills.length * 3; guard++) {
      const cycle = findCycle(keys, skills.flatMap((skill) => skill.requires.map((from) => ({ from, to: skill.key }))));
      if (!cycle) return;
      const from = cycle[cycle.length - 2] as string;
      const to = cycle[cycle.length - 1] as string;
      const index = skills.findIndex((skill) => skill.key === to);
      const skill = skills[index] as WSkill;
      skill.requires = skill.requires.filter((key) => key !== from);
      this.note("BROKE_CYCLE", `skills[${index}].requires`, `skills "${to}" and "${from}" each required the other; "${to}" no longer requires "${from}"`);
    }
  }

  /** Kind is authoritative; difficulty follows it. */
  alignBossDifficulty(): void {
    for (const { quest, path } of allQuests(this.campaign)) {
      if (quest.kind === "BOSS" && quest.difficulty !== "BOSS") {
        this.note("ALIGNED_BOSS", path, `trial "${quest.key}" is now rated BOSS`);
        quest.difficulty = "BOSS";
      } else if (quest.kind !== "BOSS" && quest.difficulty === "BOSS") {
        this.note("ALIGNED_BOSS", path, `"${quest.key}" is not a trial, so it is rated HARD`);
        quest.difficulty = "HARD";
      }
    }
  }

  /** Exactly one boss per region, as the final quest of its last chain. */
  settleBosses(): void {
    this.campaign.regions.forEach((region, r) => {
      const bosses = region.chains.flatMap((chain) => chain.quests.filter((quest) => quest.kind === "BOSS"));
      // Keep the last-declared trial; demote the rest.
      for (const extra of bosses.slice(0, -1)) {
        extra.kind = "STANDARD";
        extra.difficulty = "HARD";
        this.note("DEMOTED_BOSS", `regions[${r}]`, `"${extra.key}" was a second trial in "${region.title}" and is now an ordinary quest`);
      }
      const lastChain = region.chains[region.chains.length - 1] as WChain;
      let boss = bosses[bosses.length - 1];
      if (!boss) {
        boss = this.synthesiseBoss(region, r, lastChain);
        if (!boss) return;
      }
      this.placeLast(region, r, lastChain, boss);
    });
  }

  private synthesiseBoss(region: WRegion, r: number, lastChain: WChain): WQuest | undefined {
    if (lastChain.quests.length < BOUNDS.questsPerChain.max) {
      const taken = new Set(allQuests(this.campaign).map(({ quest }) => quest.key));
      const base = `${region.key}-trial`.slice(0, 48);
      const key = taken.has(base) || !KEY_PATTERN.test(base) ? uniqueKey(base, taken) : base;
      const regionSkills = [...new Set(region.chains.flatMap((chain) => chain.quests.flatMap((quest) => quest.skillKeys)))];
      const boss: WQuest = {
        key,
        title: truncateAtWordBoundary(`Trial of ${region.title}`, BOUNDS.questTitle.max),
        flavorText: "The Guild seals every region with a trial. This one asks for everything the road here taught you.",
        objective: `Combine what you practised across ${truncateAtWordBoundary(region.title, 60)} into one finished piece of work that someone else can see or use.`,
        acceptanceCriteria: [
          "Each earlier quest of the region shows up in the finished work",
          "Another person has seen, heard or used the result",
        ],
        difficulty: "BOSS",
        kind: "BOSS",
        estimatedMinutes: 180,
        skillKeys: regionSkills.slice(0, BOUNDS.questSkills.max),
        requires: [],
        requiresAnyOf: [],
      };
      if (boss.skillKeys.length === 0 && this.campaign.skills[0]) boss.skillKeys = [this.campaign.skills[0].key];
      lastChain.quests.push(boss);
      this.note("SYNTHESISED_BOSS", `regions[${r}]`, `"${region.title}" had no trial, so the Guild set one: "${boss.title}"`);
      return boss;
    }
    const promoted = lastChain.quests[lastChain.quests.length - 1] as WQuest;
    promoted.kind = "BOSS";
    promoted.difficulty = "BOSS";
    this.note("PROMOTED_BOSS", `regions[${r}]`, `"${region.title}" had no trial, so its final quest "${promoted.key}" became one`);
    return promoted;
  }

  private placeLast(region: WRegion, r: number, lastChain: WChain, boss: WQuest): void {
    if (lastChain.quests[lastChain.quests.length - 1] === boss) return;
    const home = region.chains.find((chain) => chain.quests.includes(boss)) as WChain;
    const from = home.quests.indexOf(boss);
    if (home === lastChain || (lastChain.quests.length < BOUNDS.questsPerChain.max && home.quests.length > BOUNDS.questsPerChain.min)) {
      home.quests.splice(from, 1);
      lastChain.quests.push(boss);
    } else {
      // Neither chain can change size: swap the trial with the final quest.
      const last = lastChain.quests.length - 1;
      home.quests[from] = lastChain.quests[last] as WQuest;
      lastChain.quests[last] = boss;
    }
    this.note("MOVED_BOSS", `regions[${r}]`, `trial "${boss.key}" now closes "${region.title}"`);
  }

  /** The trial requires every chain's terminal quest. Adds; only trims what cannot fit. */
  guardBosses(): void {
    const view = this.campaign as unknown as CandidateCampaign;
    this.campaign.regions.forEach((region, r) => {
      const lastChain = region.chains[region.chains.length - 1] as WChain;
      const boss = lastChain.quests[lastChain.quests.length - 1] as WQuest;
      if (boss.kind !== "BOSS") return;
      const terminals = terminalQuestKeys(view, r);
      const missing = terminals.filter((key) => !boss.requires.includes(key));
      if (missing.length === 0) return;
      const extras = boss.requires.filter((key) => !terminals.includes(key));
      const room = BOUNDS.requires.max - terminals.length;
      boss.requires = [...terminals, ...extras.slice(0, Math.max(0, room))];
      boss.requiresAnyOf = boss.requiresAnyOf.filter((key) => !terminals.includes(key));
      this.note("GUARDED_BOSS", `regions[${r}]`, `trial "${boss.key}" now waits on ${missing.join(", ")}`);
      for (const dropped of extras.slice(Math.max(0, room)))
        this.note("TRIMMED_BOSS", `regions[${r}]`, `trial "${boss.key}" had too many requirements; "${dropped}" is implied by the chain it ends`);
    });
  }

  /** A later chain step with no prerequisite is tied to the step before it. */
  rootOrphans(): void {
    this.campaign.regions.forEach((region, r) =>
      region.chains.forEach((chain, c) =>
        chain.quests.forEach((quest, q) => {
          if (q === 0 || quest.requires.length > 0 || quest.requiresAnyOf.length > 0) return;
          const previous = chain.quests[q - 1] as WQuest;
          quest.requires = [previous.key];
          this.note("ROOTED_ORPHAN", `regions[${r}].chains[${c}].quests[${q}]`, `"${quest.key}" stood on nothing; it now follows "${previous.key}"`);
        }),
      ),
    );
  }

  pass(): void {
    this.renameDuplicates();
    this.pruneQuestEdges();
    this.pruneSkillReferences();
    this.breakQuestCycles();
    this.breakSkillCycles();
    this.alignBossDifficulty();
    this.settleBosses();
    this.guardBosses();
    this.rootOrphans();
    // Moving and guarding a boss can never introduce a cycle (a boss only gains
    // edges FROM its own region's chains, and nothing in its region requires
    // it), but the next pass re-checks every gate regardless.
  }
}

export type RepairOutcome =
  | { readonly ok: true; readonly campaign: CandidateCampaign; readonly notes: readonly RepairNote[]; readonly passes: number }
  | { readonly ok: false; readonly issues: readonly GateIssue[]; readonly notes: readonly RepairNote[] };

/**
 * Runs Gates 2–4, repairing what can be repaired, until the campaign passes or
 * the bound is reached. Quality and safety failures reject immediately.
 */
export function validateAndRepair(input: CandidateCampaign): RepairOutcome {
  let current = clone(input);
  const notes: RepairNote[] = [];
  for (let pass = 0; pass <= MAX_REPAIR_PASSES; pass++) {
    const issues = runDomainGates(current as unknown as CandidateCampaign);
    if (issues.length === 0) return { ok: true, campaign: current as unknown as CandidateCampaign, notes, passes: pass };
    // Content problems are never repaired: reject, so a fallback can run.
    if (issues.some((found) => found.gate === "QUALITY" || found.code === "TOO_MANY_QUESTS")) return { ok: false, issues, notes };
    if (!issues.some((found) => found.repairable) || pass === MAX_REPAIR_PASSES) return { ok: false, issues, notes };
    const repairer = new Repairer(current);
    repairer.pass();
    notes.push(...repairer.notes);
    current = repairer.campaign;
  }
  /* c8 ignore next */
  return { ok: false, issues: runDomainGates(current as unknown as CandidateCampaign), notes };
}

/** The in-world line for a set of repairs: "The Guild scribes corrected two conflicting decrees." */
export function describeRepairs(notes: readonly RepairNote[]): string | null {
  if (notes.length === 0) return null;
  const count = notes.length;
  const words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  const amount = count < words.length ? (words[count] as string) : String(count);
  return `The Guild scribes corrected ${amount} conflicting decree${count === 1 ? "" : "s"}.`;
}
