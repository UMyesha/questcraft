/**
 * DERIVED availability — never a persisted progress state.
 *
 * `LOCKED` and `AVAILABLE` are a pure function of the prerequisite graph and the
 * set of completed quests. Persisting them would mean cascade-updating every
 * downstream quest inside the completion transaction, would go stale the moment a
 * campaign is edited, and would let a stored status disagree with the graph. So
 * they are computed on read, here.
 *
 * `Availability` carries the UNMET REQUIREMENTS rather than a bare boolean, so
 * the UI can say "Sealed — the Guild requires Variables & Types" without
 * re-deriving the reason. The client derives nothing.
 *
 * Group semantics: a group is satisfied when at least `requireCount` of its edges
 * are satisfied, and a quest is available when EVERY group is satisfied.
 *   AND   = one group, requireCount === edges.length
 *   OR    = one group, requireCount === 1
 *   k-of-n= one group, requireCount === k
 *   AND-of-ORs = several groups
 * Arbitrary boolean expression trees are deliberately not supported: a NOT cannot
 * be drawn on a map or explained to a player.
 */
import { LOWEST_RANK, meetsRank, type SkillRank } from "../xp/mastery";

export interface QuestRef {
  readonly questId: string;
  readonly title: string;
}

export type UnmetRequirement =
  | { readonly kind: "QUEST"; readonly questId: string; readonly title: string }
  | { readonly kind: "SKILL_RANK"; readonly skillId: string; readonly needed: SkillRank; readonly have: SkillRank }
  | {
      readonly kind: "GROUP";
      readonly groupId: string;
      readonly label: string | null;
      readonly needed: number;
      readonly have: number;
      readonly options: readonly QuestRef[];
    };

export type Availability =
  | { readonly kind: "AVAILABLE" }
  | { readonly kind: "LOCKED"; readonly unmet: readonly UnmetRequirement[] };

export const AVAILABLE: Availability = Object.freeze({ kind: "AVAILABLE" as const });

export interface PrereqEdge {
  readonly requiresQuestId?: string;
  readonly requiresSkillId?: string;
  readonly requiresRank?: SkillRank;
}

export interface PrereqGroup {
  readonly id: string;
  readonly requireCount: number;
  readonly label?: string | null;
  readonly edges: readonly PrereqEdge[];
}

export interface QuestNode {
  readonly id: string;
  readonly key: string;
  readonly title: string;
  readonly prereqGroups: readonly PrereqGroup[];
}

export interface EvaluationContext {
  readonly completedQuestIds: ReadonlySet<string>;
  readonly masteryBySkillId?: ReadonlyMap<string, SkillRank>;
  /** Titles for referenced quests, so lock reasons read as prose. */
  readonly questTitles?: ReadonlyMap<string, string>;
}

function isQuestEdge(edge: PrereqEdge): edge is PrereqEdge & { requiresQuestId: string } {
  return typeof edge.requiresQuestId === "string" && edge.requiresQuestId !== "";
}

function isSkillEdge(edge: PrereqEdge): edge is PrereqEdge & { requiresSkillId: string; requiresRank: SkillRank } {
  return typeof edge.requiresSkillId === "string" && edge.requiresSkillId !== "" && edge.requiresRank !== undefined;
}

export function isEdgeSatisfied(edge: PrereqEdge, context: EvaluationContext): boolean {
  if (isQuestEdge(edge)) return context.completedQuestIds.has(edge.requiresQuestId);
  if (isSkillEdge(edge)) {
    const have = context.masteryBySkillId?.get(edge.requiresSkillId) ?? LOWEST_RANK;
    return meetsRank(have, edge.requiresRank);
  }
  // A malformed edge is never silently satisfied.
  return false;
}

function titleOf(questId: string, context: EvaluationContext): string {
  return context.questTitles?.get(questId) ?? questId;
}

function unmetForGroup(group: PrereqGroup, satisfied: number, context: EvaluationContext): UnmetRequirement {
  const onlyEdge = group.requireCount === 1 && group.edges.length === 1 ? group.edges[0] : undefined;
  if (onlyEdge && isQuestEdge(onlyEdge)) {
    return { kind: "QUEST", questId: onlyEdge.requiresQuestId, title: titleOf(onlyEdge.requiresQuestId, context) };
  }
  if (onlyEdge && isSkillEdge(onlyEdge)) {
    return {
      kind: "SKILL_RANK",
      skillId: onlyEdge.requiresSkillId,
      needed: onlyEdge.requiresRank,
      have: context.masteryBySkillId?.get(onlyEdge.requiresSkillId) ?? LOWEST_RANK,
    };
  }
  return {
    kind: "GROUP",
    groupId: group.id,
    label: group.label ?? null,
    needed: group.requireCount,
    have: satisfied,
    options: group.edges.filter(isQuestEdge).map((edge) => ({
      questId: edge.requiresQuestId,
      title: titleOf(edge.requiresQuestId, context),
    })),
  };
}

export function isGroupSatisfied(group: PrereqGroup, context: EvaluationContext): boolean {
  if (group.requireCount <= 0) return true;
  return group.edges.filter((edge) => isEdgeSatisfied(edge, context)).length >= group.requireCount;
}

/** O(E) over the quest's own prerequisite edges. */
export function evaluateAvailability(quest: QuestNode, context: EvaluationContext): Availability {
  const unmet: UnmetRequirement[] = [];
  for (const group of quest.prereqGroups) {
    if (isGroupSatisfied(group, context)) continue;
    const satisfied = group.edges.filter((edge) => isEdgeSatisfied(edge, context)).length;
    unmet.push(unmetForGroup(group, satisfied, context));
  }
  return unmet.length === 0 ? AVAILABLE : { kind: "LOCKED", unmet };
}

/** One pass over every quest: O(E) across the whole campaign. */
export function evaluateAll(
  quests: readonly QuestNode[],
  context: EvaluationContext,
): Map<string, Availability> {
  const result = new Map<string, Availability>();
  for (const quest of quests) result.set(quest.id, evaluateAvailability(quest, context));
  return result;
}

export function isAvailable(availability: Availability): boolean {
  return availability.kind === "AVAILABLE";
}

export function availabilityEquals(a: Availability, b: Availability): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "AVAILABLE") return true;
  const other = b as Extract<Availability, { kind: "LOCKED" }>;
  return JSON.stringify(a.unmet) === JSON.stringify(other.unmet);
}

/**
 * What changed between two evaluations — exactly the `quests` array of a
 * WorldPatch, so the client is told only what moved.
 */
export function diffAvailability(
  before: ReadonlyMap<string, Availability>,
  after: ReadonlyMap<string, Availability>,
): Array<{ questId: string; availability: Availability }> {
  const changes: Array<{ questId: string; availability: Availability }> = [];
  for (const [questId, availability] of after) {
    const previous = before.get(questId);
    if (previous === undefined || !availabilityEquals(previous, availability)) {
      changes.push({ questId, availability });
    }
  }
  return changes;
}

/** Human-readable lock reasons, in the Guild's vocabulary. */
export function describeUnmet(requirement: UnmetRequirement): string {
  switch (requirement.kind) {
    case "QUEST":
      return `Complete “${requirement.title}”`;
    case "SKILL_RANK":
      return `Reach ${requirement.needed} in ${requirement.skillId} (currently ${requirement.have})`;
    case "GROUP": {
      const label = requirement.label ? `${requirement.label}: ` : "";
      const total = requirement.options.length;
      const scope = total > 0 ? ` of ${total}` : "";
      return `${label}Complete any ${requirement.needed}${scope} (${requirement.have} done)`;
    }
  }
}

export function describeAvailability(availability: Availability): string[] {
  return availability.kind === "AVAILABLE" ? [] : availability.unmet.map(describeUnmet);
}
