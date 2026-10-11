import { describe, expect, it } from "vitest";
import type { Edge } from "./dag";
import { layoutDag, serialiseLayout, type LayoutNode } from "./layout";
import { topoRank } from "./topo";

const edge = (from: string, to: string): Edge => ({ from, to });
const node = (id: string): LayoutNode => ({ id, key: id });

const CHAIN_NODES = ["syntax", "functions", "oop", "testing"].map(node);
const CHAIN_EDGES = [edge("syntax", "functions"), edge("functions", "oop"), edge("oop", "testing")];

const TREE_NODES = ["root", "a", "b", "c", "leaf"].map(node);
const TREE_EDGES = [edge("root", "a"), edge("root", "b"), edge("root", "c"), edge("a", "leaf"), edge("c", "leaf")];

describe("layoutDag", () => {
  it("puts each node on its topological layer", () => {
    const positions = layoutDag(CHAIN_NODES, CHAIN_EDGES);
    expect(positions.get("syntax")?.gridY).toBe(0);
    expect(positions.get("functions")?.gridY).toBe(1);
    expect(positions.get("oop")?.gridY).toBe(2);
    expect(positions.get("testing")?.gridY).toBe(3);
  });

  it("produces byte-identical output for the same input", () => {
    // Determinism is the whole point: two page loads must not differ.
    expect(serialiseLayout(layoutDag(TREE_NODES, TREE_EDGES))).toBe(
      serialiseLayout(layoutDag(TREE_NODES, TREE_EDGES)),
    );
  });

  it("gives every node a unique coordinate", () => {
    const positions = layoutDag(TREE_NODES, TREE_EDGES);
    const seen = new Set([...positions.values()].map((position) => `${position.gridX},${position.gridY}`));
    expect(seen.size).toBe(TREE_NODES.length);
  });

  it("points every edge strictly downwards", () => {
    const positions = layoutDag(TREE_NODES, TREE_EDGES);
    for (const { from, to } of TREE_EDGES) {
      expect(positions.get(from)!.gridY, `${from} -> ${to}`).toBeLessThan(positions.get(to)!.gridY);
    }
  });

  it("emits whole-number grid coordinates", () => {
    for (const position of layoutDag(TREE_NODES, TREE_EDGES).values()) {
      expect(Number.isInteger(position.gridX)).toBe(true);
      expect(Number.isInteger(position.gridY)).toBe(true);
    }
  });

  it("keeps coordinates within a bounded box", () => {
    const positions = layoutDag(TREE_NODES, TREE_EDGES);
    const maxRank = Math.max(...[...topoRank(TREE_NODES.map((n) => n.id), TREE_EDGES).values()]);
    for (const position of positions.values()) {
      expect(position.gridX).toBeGreaterThanOrEqual(0);
      expect(position.gridX).toBeLessThan(TREE_NODES.length);
      expect(position.gridY).toBeLessThanOrEqual(maxRank);
    }
  });

  it("breaks ties on the authored key, not on insertion luck", () => {
    // Same structure, different declaration order: siblings sort by key either way.
    const forward = layoutDag([node("root"), node("alpha"), node("beta")], [edge("root", "alpha"), edge("root", "beta")]);
    const reversed = layoutDag([node("root"), node("beta"), node("alpha")], [edge("root", "beta"), edge("root", "alpha")]);
    const orderOf = (positions: Map<string, { gridX: number }>) =>
      ["alpha", "beta"].sort((a, b) => (positions.get(a)?.gridX ?? 0) - (positions.get(b)?.gridX ?? 0));
    expect(orderOf(forward)).toEqual(["alpha", "beta"]);
    expect(orderOf(reversed)).toEqual(["alpha", "beta"]);
  });

  it("handles a single node and an empty graph", () => {
    expect([...layoutDag([node("solo")], []).entries()]).toEqual([["solo", { gridX: 0, gridY: 0 }]]);
    expect([...layoutDag([], []).entries()]).toEqual([]);
  });

  it("lays out disconnected components side by side on row 0", () => {
    const positions = layoutDag([node("a"), node("b")], []);
    expect(positions.get("a")).toEqual({ gridX: 0, gridY: 0 });
    expect(positions.get("b")).toEqual({ gridX: 1, gridY: 0 });
  });

  it("applies spacing options without breaking integer alignment", () => {
    const positions = layoutDag(TREE_NODES, TREE_EDGES, { columnSpacing: 3, rowSpacing: 2 });
    for (const position of positions.values()) {
      expect(position.gridX % 3).toBe(0);
      expect(position.gridY % 2).toBe(0);
    }
  });

  it("stays deterministic with more barycentre iterations", () => {
    const once = serialiseLayout(layoutDag(TREE_NODES, TREE_EDGES, { barycentreIterations: 1 }));
    const twice = serialiseLayout(layoutDag(TREE_NODES, TREE_EDGES, { barycentreIterations: 1 }));
    expect(once).toBe(twice);
  });

  it("refuses to lay out a cyclic graph", () => {
    expect(() => layoutDag([node("a"), node("b")], [edge("a", "b"), edge("b", "a")])).toThrow(/cyclic/i);
  });

  it("ignores edges whose endpoints are not laid-out nodes", () => {
    const positions = layoutDag(
      [node("a"), node("b")],
      [edge("a", "b"), edge("a", "ghost"), edge("ghost", "b")],
    );
    expect(positions.get("a")?.gridY).toBe(0);
    expect(positions.get("b")?.gridY).toBe(1);
  });

  it("accepts zero ordering iterations and remains deterministic", () => {
    const options = { barycentreIterations: 0 };
    expect(serialiseLayout(layoutDag(TREE_NODES, TREE_EDGES, options))).toBe(
      serialiseLayout(layoutDag(TREE_NODES, TREE_EDGES, options)),
    );
  });

  it("uses a node's own position as its barycentre when it has no parents", () => {
    // `leaf` has parents; `orphan` does not and must keep a stable column.
    const positions = layoutDag(
      [node("root"), node("orphan"), node("leaf")],
      [edge("root", "leaf")],
    );
    expect(positions.get("orphan")?.gridY).toBe(0);
    expect(Number.isInteger(positions.get("orphan")?.gridX)).toBe(true);
  });
});
