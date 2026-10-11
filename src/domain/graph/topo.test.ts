import { describe, expect, it } from "vitest";
import type { Edge } from "./dag";
import { maxRank, respectsTopology, rootNodes, topoOrder, topoRank } from "./topo";

const edge = (from: string, to: string): Edge => ({ from, to });

describe("topoOrder", () => {
  it("orders a chain", () => {
    expect(topoOrder(["c", "a", "b"], [edge("a", "b"), edge("b", "c")])).toEqual(["a", "b", "c"]);
  });

  it("keeps declaration order among independent nodes", () => {
    expect(topoOrder(["a", "b", "c"], [])).toEqual(["a", "b", "c"]);
  });

  it("returns null for a cyclic graph", () => {
    expect(topoOrder(["a", "b"], [edge("a", "b"), edge("b", "a")])).toBeNull();
  });

  it("is deterministic", () => {
    const nodes = ["a", "b", "c", "d"];
    const edges = [edge("a", "b"), edge("a", "c"), edge("b", "d"), edge("c", "d")];
    expect(topoOrder(nodes, edges)).toEqual(topoOrder(nodes, edges));
  });
});

describe("topoRank", () => {
  it("places roots at rank 0", () => {
    const ranks = topoRank(["a", "b"], [edge("a", "b")]);
    expect(ranks.get("a")).toBe(0);
    expect(ranks.get("b")).toBe(1);
  });

  it("uses the LONGEST path, not the shortest", () => {
    // a -> b -> c and a -> c: c must sit below b, not beside it.
    const ranks = topoRank(["a", "b", "c"], [edge("a", "b"), edge("b", "c"), edge("a", "c")]);
    expect(ranks.get("c")).toBe(2);
  });

  it("ranks a diamond consistently", () => {
    const ranks = topoRank(["a", "b", "c", "d"], [edge("a", "b"), edge("a", "c"), edge("b", "d"), edge("c", "d")]);
    expect([ranks.get("a"), ranks.get("b"), ranks.get("c"), ranks.get("d")]).toEqual([0, 1, 1, 2]);
  });

  it("satisfies rank(from) < rank(to) for every edge", () => {
    const nodes = ["a", "b", "c", "d", "e"];
    const edges = [edge("a", "b"), edge("b", "c"), edge("a", "d"), edge("d", "e"), edge("c", "e")];
    expect(respectsTopology(edges, topoRank(nodes, edges))).toBe(true);
  });

  it("throws on a cycle, naming the path", () => {
    expect(() => topoRank(["a", "b"], [edge("a", "b"), edge("b", "a")])).toThrow(/a -> b -> a/);
  });

  it("is deterministic", () => {
    const nodes = ["a", "b", "c"];
    const edges = [edge("a", "b"), edge("b", "c")];
    expect([...topoRank(nodes, edges)]).toEqual([...topoRank(nodes, edges)]);
  });
});

describe("respectsTopology", () => {
  it("rejects an edge that points upwards", () => {
    const ranks = new Map([
      ["a", 2],
      ["b", 1],
    ]);
    expect(respectsTopology([edge("a", "b")], ranks)).toBe(false);
  });

  it("rejects an edge between equally ranked nodes", () => {
    const ranks = new Map([
      ["a", 1],
      ["b", 1],
    ]);
    expect(respectsTopology([edge("a", "b")], ranks)).toBe(false);
  });

  it("ignores edges whose endpoints are not ranked", () => {
    expect(respectsTopology([edge("ghost", "a")], new Map([["a", 0]]))).toBe(true);
  });
});

describe("maxRank and rootNodes", () => {
  it("reports the deepest layer", () => {
    expect(maxRank(topoRank(["a", "b", "c"], [edge("a", "b"), edge("b", "c")]))).toBe(2);
    expect(maxRank(new Map())).toBe(0);
  });

  it("finds the nodes with no prerequisites", () => {
    expect(rootNodes(["a", "b", "c"], [edge("a", "b"), edge("a", "c")])).toEqual(["a"]);
    expect(rootNodes(["a", "b"], [])).toEqual(["a", "b"]);
  });
});

describe("edges with unknown endpoints", () => {
  it("are ignored consistently by ordering, ranking and roots", () => {
    expect(topoOrder(["a"], [edge("a", "ghost"), edge("ghost", "a")])).toEqual(["a"]);
    expect(topoRank(["a"], [edge("ghost", "a")]).get("a")).toBe(0);
    expect(rootNodes(["a"], [edge("ghost", "a")])).toEqual(["a"]);
  });

  it("handles an empty graph", () => {
    expect(topoOrder([], [])).toEqual([]);
    expect([...topoRank([], [])]).toEqual([]);
    expect(rootNodes([], [])).toEqual([]);
  });
});
