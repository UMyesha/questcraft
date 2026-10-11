import { describe, expect, it } from "vitest";
import {
  assertAcyclic,
  buildAdjacency,
  dependenciesOf,
  dependentsOf,
  findCycle,
  findDanglingEdges,
  isAcyclic,
  type Edge,
} from "./dag";

const edge = (from: string, to: string): Edge => ({ from, to });

describe("buildAdjacency", () => {
  it("lists successors in declaration order", () => {
    const adjacency = buildAdjacency(["a", "b", "c"], [edge("a", "c"), edge("a", "b")]);
    expect(adjacency.get("a")).toEqual(["c", "b"]);
    expect(adjacency.get("b")).toEqual([]);
  });

  it("ignores edges with unknown endpoints", () => {
    const adjacency = buildAdjacency(["a"], [edge("a", "ghost"), edge("ghost", "a")]);
    expect(adjacency.get("a")).toEqual([]);
    expect(adjacency.has("ghost")).toBe(false);
  });
});

describe("findDanglingEdges", () => {
  it("reports edges pointing at undeclared nodes", () => {
    expect(findDanglingEdges(["a", "b"], [edge("a", "b"), edge("a", "ghost")])).toEqual([edge("a", "ghost")]);
  });

  it("returns nothing for a well-formed graph", () => {
    expect(findDanglingEdges(["a", "b"], [edge("a", "b")])).toEqual([]);
  });
});

describe("findCycle", () => {
  it("returns null for a DAG", () => {
    expect(findCycle(["a", "b", "c"], [edge("a", "b"), edge("b", "c"), edge("a", "c")])).toBeNull();
    expect(isAcyclic(["a", "b"], [edge("a", "b")])).toBe(true);
  });

  it("returns null for an empty graph and for isolated nodes", () => {
    expect(findCycle([], [])).toBeNull();
    expect(findCycle(["a", "b"], [])).toBeNull();
  });

  it("returns the actual cycle path, starting and ending on the same node", () => {
    const cycle = findCycle(["a", "b", "c"], [edge("a", "b"), edge("b", "c"), edge("c", "a")]);
    expect(cycle).toEqual(["a", "b", "c", "a"]);
  });

  it("finds a two-node cycle", () => {
    expect(findCycle(["a", "b"], [edge("a", "b"), edge("b", "a")])).toEqual(["a", "b", "a"]);
  });

  it("finds a self-loop", () => {
    expect(findCycle(["a"], [edge("a", "a")])).toEqual(["a", "a"]);
  });

  it("finds a cycle that is not reachable from the first node", () => {
    const cycle = findCycle(["root", "x", "y"], [edge("root", "x"), edge("x", "y"), edge("y", "x")]);
    expect(cycle).toEqual(["x", "y", "x"]);
  });

  it("is deterministic across repeated runs", () => {
    const nodes = ["a", "b", "c", "d"];
    const edges = [edge("a", "b"), edge("b", "c"), edge("c", "b"), edge("c", "d")];
    expect(findCycle(nodes, edges)).toEqual(findCycle(nodes, edges));
  });

  it("does not mistake a diamond for a cycle", () => {
    const edges = [edge("a", "b"), edge("a", "c"), edge("b", "d"), edge("c", "d")];
    expect(findCycle(["a", "b", "c", "d"], edges)).toBeNull();
  });
});

describe("assertAcyclic", () => {
  it("passes for a DAG and throws with the path for a cycle", () => {
    expect(() => assertAcyclic(["a", "b"], [edge("a", "b")])).not.toThrow();
    expect(() => assertAcyclic(["a", "b"], [edge("a", "b"), edge("b", "a")])).toThrow(/a -> b -> a/);
  });
});

describe("dependents and dependencies", () => {
  const edges = [edge("a", "b"), edge("a", "c"), edge("b", "d")];

  it("lists what a node unlocks", () => {
    expect(dependentsOf("a", edges)).toEqual(["b", "c"]);
    expect(dependentsOf("d", edges)).toEqual([]);
  });

  it("lists what a node requires", () => {
    expect(dependenciesOf("d", edges)).toEqual(["b"]);
    expect(dependenciesOf("a", edges)).toEqual([]);
  });
});
