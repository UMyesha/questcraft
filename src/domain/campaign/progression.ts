/**
 * Reasoning about prerequisite groups before a campaign exists in the database.
 *
 * Two questions the gates and `ingestCampaign` both need answered exactly:
 *
 *  - **Is it achievable?** Starting from nothing completed, can every quest
 *    eventually be completed? A group is satisfied once `requireCount` of its
 *    members are complete; a quest is completable once every group is. This is
 *    the simulation the real availability engine would run, played to a
 *    fixpoint.
 *  - **Is a quest guaranteed to sit behind a gate?** Not "does some path pass
 *    through the gate" but "can the quest become available WITHOUT the gate
 *    being complete". OR groups make that subtle — one unguarded alternative is
 *    a bypass — so it is computed, not eyeballed.
 */

export interface GroupSpec {
  readonly requireCount: number;
  readonly members: readonly string[];
}

export interface ProgressionNode {
  readonly key: string;
  readonly groups: readonly GroupSpec[];
}

/** Nodes that can never be completed, in declaration order. Empty means achievable. */
export function unachievable(nodes: readonly ProgressionNode[]): string[] {
  const done = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of nodes) {
      if (done.has(node.key)) continue;
      const ready = node.groups.every(
        (group) => group.members.filter((member) => done.has(member)).length >= group.requireCount,
      );
      if (ready) {
        done.add(node.key);
        changed = true;
      }
    }
  }
  return nodes.filter((node) => !done.has(node.key)).map((node) => node.key);
}

/**
 * Every node that cannot become available until `gateKey` is complete.
 *
 * A node is gated if some group of it cannot be satisfied using ungated
 * members alone (fewer than `requireCount` ungated members). Computed to a
 * fixpoint, so it is correct for any acyclic graph regardless of order.
 */
export function gatedBy(nodes: readonly ProgressionNode[], gateKey: string): Set<string> {
  const gated = new Set<string>([gateKey]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of nodes) {
      if (gated.has(node.key)) continue;
      const blocked = node.groups.some(
        (group) =>
          group.members.filter((member) => !gated.has(member)).length < group.requireCount,
      );
      if (blocked) {
        gated.add(node.key);
        changed = true;
      }
    }
  }
  return gated;
}
