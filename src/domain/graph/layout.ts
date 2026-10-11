/**
 * Deterministic DAG layout for the skill tree and campaign map.
 *
 * Computed once at ingest and stored as integer GRID coordinates (tile units, not
 * pixels), never recomputed at runtime:
 *
 * - A tree that re-flows when you complete a node feels broken; players build
 *   spatial memory of their tree.
 * - Force-directed layouts are seed- and iteration-dependent, so two page loads
 *   would differ — a bug that takes a week to chase.
 * - Phaser needs tile-aligned integers; a physics simulation gives 143.7291.
 * - Storing tile units means changing the tile size never invalidates the data.
 *
 * Sugiyama-lite in three passes: longest-path layering, barycentre ordering with
 * a FIXED iteration count (bounded is deterministic; until-convergence is not)
 * and a stable tie-break on the authored key, then integer coordinate assignment.
 */
import type { Edge } from "./dag";
import { topoRank } from "./topo";

export interface LayoutNode {
  readonly id: string;
  /** Stable authored slug — the deterministic tie-break. */
  readonly key: string;
}

export interface GridPosition {
  readonly gridX: number;
  readonly gridY: number;
}

export interface LayoutOptions {
  readonly columnSpacing?: number;
  readonly rowSpacing?: number;
  readonly barycentreIterations?: number;
}

const DEFAULTS = { columnSpacing: 1, rowSpacing: 1, barycentreIterations: 2 } as const;

export function layoutDag(
  nodes: readonly LayoutNode[],
  edges: readonly Edge[],
  options: LayoutOptions = {},
): Map<string, GridPosition> {
  const columnSpacing = options.columnSpacing ?? DEFAULTS.columnSpacing;
  const rowSpacing = options.rowSpacing ?? DEFAULTS.rowSpacing;
  const iterations = options.barycentreIterations ?? DEFAULTS.barycentreIterations;

  const ids = nodes.map((node) => node.id);
  const ranks = topoRank(ids, edges);
  const keyById = new Map(nodes.map((node) => [node.id, node.key]));

  // Every map below is seeded for every node, so no lookup needs a fallback.
  const parents = new Map<string, string[]>();
  for (const node of nodes) parents.set(node.id, []);
  for (const edge of edges) {
    if (!keyById.has(edge.from) || !keyById.has(edge.to)) continue;
    (parents.get(edge.to) as string[]).push(edge.from);
  }

  // Pass 1 — layering. Declaration order seeds each layer.
  const layers = new Map<number, string[]>();
  for (const node of nodes) {
    const rank = ranks.get(node.id) as number;
    const layer = layers.get(rank);
    if (layer) layer.push(node.id);
    else layers.set(rank, [node.id]);
  }
  const orderedLayers = [...layers.entries()].sort((a, b) => a[0] - b[0]);

  const indexOf = new Map<string, number>();
  for (const [, layer] of orderedLayers) layer.forEach((id, index) => indexOf.set(id, index));

  // Pass 2 — ordering by barycentre of parents, bounded iterations.
  for (let iteration = 0; iteration < iterations; iteration++) {
    for (const [, layer] of orderedLayers) {
      const barycentres = new Map<string, number>();
      for (const id of layer) {
        const parentIndices = (parents.get(id) as string[]).map((parent) => indexOf.get(parent) as number);
        barycentres.set(
          id,
          parentIndices.length === 0
            ? (indexOf.get(id) as number)
            : parentIndices.reduce((sum, index) => sum + index, 0) / parentIndices.length,
        );
      }
      layer.sort((a, b) => {
        const difference = (barycentres.get(a) as number) - (barycentres.get(b) as number);
        if (difference !== 0) return difference;
        // Stable, deterministic tie-break on the authored key.
        const keyA = keyById.get(a) as string;
        const keyB = keyById.get(b) as string;
        return keyA < keyB ? -1 : keyA > keyB ? 1 : 0;
      });
      layer.forEach((id, index) => indexOf.set(id, index));
    }
  }

  // Pass 3 — integer coordinates, each layer centred under the widest one.
  const widest = orderedLayers.reduce((widestSoFar, [, layer]) => Math.max(widestSoFar, layer.length), 0);
  const positions = new Map<string, GridPosition>();
  for (const [rank, layer] of orderedLayers) {
    const offset = Math.floor((widest - layer.length) / 2);
    layer.forEach((id, index) => {
      positions.set(id, { gridX: (offset + index) * columnSpacing, gridY: rank * rowSpacing });
    });
  }
  return positions;
}

/** Serialisation used by tests to assert byte-identical output. */
export function serialiseLayout(positions: ReadonlyMap<string, GridPosition>): string {
  return JSON.stringify([...positions.entries()]);
}
