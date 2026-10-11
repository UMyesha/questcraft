/**
 * Topological ranking via Kahn's algorithm with longest-path layering.
 *
 * `topoRank` is the structural invariant that makes cycles impossible to
 * reintroduce: every edge must satisfy `rank(from) < rank(to)`, which is a single
 * cheap comparison instead of a recursive graph walk. Ranks also become the
 * vertical layers of the skill-tree layout.
 *
 * Deterministic: the ready queue is seeded and extended in the caller's
 * declaration order, so one input yields exactly one ordering. O(V + E).
 */
import { findCycle, type Edge } from "./dag";

/** Topological order, or null when the graph has a cycle. */
export function topoOrder(nodes: readonly string[], edges: readonly Edge[]): string[] | null {
  const indegree = new Map<string, number>();
  const successors = new Map<string, string[]>();
  for (const node of nodes) {
    indegree.set(node, 0);
    successors.set(node, []);
  }
  for (const edge of edges) {
    if (!indegree.has(edge.from) || !indegree.has(edge.to)) continue;
    indegree.set(edge.to, (indegree.get(edge.to) as number) + 1);
    (successors.get(edge.from) as string[]).push(edge.to);
  }

  const queue = nodes.filter((node) => indegree.get(node) === 0);
  const order: string[] = [];
  for (let head = 0; head < queue.length; head++) {
    const node = queue[head] as string;
    order.push(node);
    for (const next of successors.get(node) as string[]) {
      const remaining = (indegree.get(next) as number) - 1;
      indegree.set(next, remaining);
      if (remaining === 0) queue.push(next);
    }
  }

  return order.length === nodes.length ? order : null;
}

/**
 * Longest-path rank per node: a node sits one layer below its deepest
 * prerequisite. Throws when the graph is cyclic, naming the cycle.
 */
export function topoRank(nodes: readonly string[], edges: readonly Edge[]): Map<string, number> {
  const order = topoOrder(nodes, edges);
  if (order === null) {
    const cycle = findCycle(nodes, edges);
    throw new Error(`Cannot rank a cyclic graph: ${cycle ? cycle.join(" -> ") : "cycle detected"}`);
  }

  const ranks = new Map<string, number>();
  const successors = new Map<string, string[]>();
  for (const node of nodes) {
    ranks.set(node, 0);
    successors.set(node, []);
  }
  for (const edge of edges) {
    if (!ranks.has(edge.from) || !ranks.has(edge.to)) continue;
    (successors.get(edge.from) as string[]).push(edge.to);
  }

  for (const node of order) {
    const rank = ranks.get(node) as number;
    for (const next of successors.get(node) as string[]) {
      if ((ranks.get(next) as number) < rank + 1) ranks.set(next, rank + 1);
    }
  }
  return ranks;
}

/** The invariant every validated graph must hold. */
export function respectsTopology(edges: readonly Edge[], ranks: ReadonlyMap<string, number>): boolean {
  return edges.every((edge) => {
    const from = ranks.get(edge.from);
    const to = ranks.get(edge.to);
    if (from === undefined || to === undefined) return true;
    return from < to;
  });
}

export function maxRank(ranks: ReadonlyMap<string, number>): number {
  let highest = 0;
  for (const rank of ranks.values()) if (rank > highest) highest = rank;
  return highest;
}

/** Nodes with no prerequisites — a campaign with none of these is unstartable. */
export function rootNodes(nodes: readonly string[], edges: readonly Edge[]): string[] {
  // Edges with an unknown endpoint are ignored here exactly as they are in
  // topoOrder/topoRank, so "root" means the same thing everywhere.
  const hasPrerequisite = new Set(
    edges.filter((edge) => nodes.includes(edge.to) && nodes.includes(edge.from)).map((edge) => edge.to),
  );
  return nodes.filter((node) => !hasPrerequisite.has(node));
}
