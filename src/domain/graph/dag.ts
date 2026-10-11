/**
 * Directed-graph primitives for the quest and skill prerequisite graphs.
 *
 * An edge means "from must be completed before to". Cycles are the one structural
 * failure a generated campaign can have that silently makes quests unreachable,
 * so `findCycle` returns the ACTUAL cycle path rather than a boolean: that path
 * feeds the deterministic repair step (drop the back-edge) and produces a
 * diagnostic a human can read.
 *
 * All traversal order follows the caller's declaration order, so results are
 * deterministic for a given input.
 */

export interface Edge {
  readonly from: string;
  readonly to: string;
}

export function buildAdjacency(nodes: readonly string[], edges: readonly Edge[]): Map<string, string[]> {
  const adjacency = new Map<string, string[]>();
  for (const node of nodes) adjacency.set(node, []);
  for (const edge of edges) {
    const list = adjacency.get(edge.from);
    if (list && adjacency.has(edge.to)) list.push(edge.to);
  }
  return adjacency;
}

/** Edges whose endpoints are not declared nodes — a dangling reference. */
export function findDanglingEdges(nodes: readonly string[], edges: readonly Edge[]): Edge[] {
  const known = new Set(nodes);
  return edges.filter((edge) => !known.has(edge.from) || !known.has(edge.to));
}

/**
 * The first cycle found, as a path that starts and ends on the same node
 * (e.g. `["a","b","a"]`), or null when the graph is acyclic.
 */
export function findCycle(nodes: readonly string[], edges: readonly Edge[]): string[] | null {
  const adjacency = buildAdjacency(nodes, edges);
  const WHITE = 0;
  const GREY = 1;
  const BLACK = 2;
  const colour = new Map<string, number>();
  const stack: string[] = [];

  const visit = (node: string): string[] | null => {
    colour.set(node, GREY);
    stack.push(node);
    // adjacency has an entry for every node, so no fallback is needed.
    for (const next of adjacency.get(node) as string[]) {
      const state = colour.get(next) ?? WHITE;
      if (state === GREY) {
        const start = stack.indexOf(next);
        return [...stack.slice(start), next];
      }
      if (state === WHITE) {
        const found = visit(next);
        if (found) return found;
      }
    }
    stack.pop();
    colour.set(node, BLACK);
    return null;
  };

  for (const node of nodes) {
    if ((colour.get(node) ?? WHITE) === WHITE) {
      const cycle = visit(node);
      if (cycle) return cycle;
    }
  }
  return null;
}

export function isAcyclic(nodes: readonly string[], edges: readonly Edge[]): boolean {
  return findCycle(nodes, edges) === null;
}

export function assertAcyclic(nodes: readonly string[], edges: readonly Edge[]): void {
  const cycle = findCycle(nodes, edges);
  if (cycle) throw new Error(`Graph contains a cycle: ${cycle.join(" -> ")}`);
}

/** Nodes unlocked by completing `nodeId` — powers "this unlocked 3 quests". */
export function dependentsOf(nodeId: string, edges: readonly Edge[]): string[] {
  return edges.filter((edge) => edge.from === nodeId).map((edge) => edge.to);
}

/** Nodes `nodeId` depends on. */
export function dependenciesOf(nodeId: string, edges: readonly Edge[]): string[] {
  return edges.filter((edge) => edge.to === nodeId).map((edge) => edge.from);
}
