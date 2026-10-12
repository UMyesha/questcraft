import { describe, expect, it } from "vitest";
import { INTERACTABLE_KINDS, type InteractableRef } from "../bridge/types";
import {
  DEFAULT_INTERACTION_RADIUS_PX,
  parseInteractables,
  pickNearest,
  refsEqual,
  toCandidates,
  type InteractionCandidate,
} from "./interaction";

const ref = (id: string, tileX = 0, tileY = 0): InteractableRef => ({
  id,
  kind: "QUEST_BOARD",
  promptText: "Read the Quest Board",
  tileX,
  tileY,
});

const candidate = (id: string, x: number, y: number): InteractionCandidate => ({ ref: ref(id), x, y });

describe("pickNearest", () => {
  it("returns null when there is nothing nearby", () => {
    expect(pickNearest({ x: 0, y: 0 }, [], 24)).toBeNull();
    expect(pickNearest({ x: 0, y: 0 }, [candidate("far", 500, 500)], 24)).toBeNull();
  });

  it("picks the nearest candidate", () => {
    const chosen = pickNearest({ x: 0, y: 0 }, [candidate("far", 20, 0), candidate("near", 5, 0)], 24);
    expect(chosen?.id).toBe("near");
  });

  it("respects the radius exactly at its edge", () => {
    expect(pickNearest({ x: 0, y: 0 }, [candidate("edge", 24, 0)], 24)?.id).toBe("edge");
    expect(pickNearest({ x: 0, y: 0 }, [candidate("just-out", 24.5, 0)], 24)).toBeNull();
  });

  it("measures distance in two dimensions", () => {
    // (3,4) is exactly 5 away; (0,6) is 6 away.
    const chosen = pickNearest({ x: 0, y: 0 }, [candidate("diagonal", 3, 4), candidate("below", 0, 6)], 24);
    expect(chosen?.id).toBe("diagonal");
  });

  it("breaks an exact tie by stable id, never by iteration order", () => {
    const left = candidate("alpha", -10, 0);
    const right = candidate("beta", 10, 0);

    // The same pair in either order must resolve identically — this is what
    // stops the prompt flickering between two equidistant objects.
    expect(pickNearest({ x: 0, y: 0 }, [left, right], 24)?.id).toBe("alpha");
    expect(pickNearest({ x: 0, y: 0 }, [right, left], 24)?.id).toBe("alpha");
  });

  it("is stable across repeated calls with unchanged input", () => {
    const candidates = [candidate("b", 8, 0), candidate("a", 8, 0)];
    const first = pickNearest({ x: 0, y: 0 }, candidates, 24);
    for (let index = 0; index < 20; index++) {
      expect(pickNearest({ x: 0, y: 0 }, candidates, 24)?.id).toBe(first?.id);
    }
  });

  it("uses a sensible default radius", () => {
    expect(DEFAULT_INTERACTION_RADIUS_PX).toBeGreaterThan(16);
    expect(pickNearest({ x: 0, y: 0 }, [candidate("near", 10, 0)])?.id).toBe("near");
  });
});

describe("parseInteractables", () => {
  const object = (overrides: Record<string, unknown> = {}) => ({
    id: 1,
    name: "quest_board",
    type: "interactable",
    x: 264,
    y: 216,
    properties: [
      { name: "kind", value: "QUEST_BOARD" },
      { name: "promptText", value: "Read the Quest Board" },
    ],
    ...overrides,
  });

  it("maps a Tiled object to a typed ref", () => {
    expect(parseInteractables([object()])).toEqual([
      {
        id: "quest_board",
        kind: "QUEST_BOARD",
        promptText: "Read the Quest Board",
        tileX: 16,
        tileY: 13,
      },
    ]);
  });

  it("accepts properties as a plain record, as some Phaser versions supply", () => {
    const parsed = parseInteractables([
      object({ properties: { kind: "GUILD_MASTER", promptText: "Speak" } }),
    ]);
    expect(parsed[0]).toMatchObject({ kind: "GUILD_MASTER", promptText: "Speak" });
  });

  it("falls back to the object type when no kind property exists", () => {
    const parsed = parseInteractables([object({ properties: undefined, type: "ACADEMY_DOOR" })]);
    expect(parsed[0]?.kind).toBe("ACADEMY_DOOR");
  });

  it("skips objects whose kind the game does not implement", () => {
    expect(parseInteractables([object({ properties: [{ name: "kind", value: "WARP_GATE" }] })])).toEqual([]);
    expect(parseInteractables([object({ properties: undefined, type: "interactable" })])).toEqual([]);
  });

  it("falls back to a generated id and a default prompt", () => {
    const parsed = parseInteractables([
      object({ name: "", properties: [{ name: "kind", value: "WORKSHOP_DOOR" }] }),
    ]);
    expect(parsed[0]).toMatchObject({ id: "interactable-1", promptText: "Interact" });
  });

  it("carries an optional targetId when present", () => {
    const parsed = parseInteractables([
      object({
        properties: [
          { name: "kind", value: "QUEST_BOARD" },
          { name: "targetId", value: "region-2" },
        ],
      }),
    ]);
    expect(parsed[0]?.targetId).toBe("region-2");
  });

  it("knows every approved kind", () => {
    const parsed = parseInteractables(
      INTERACTABLE_KINDS.map((kind, index) => object({ id: index, name: kind, properties: [{ name: "kind", value: kind }] })),
    );
    expect(parsed.map((entry) => entry.kind)).toEqual([...INTERACTABLE_KINDS]);
  });
});

describe("toCandidates", () => {
  it("places each candidate at the centre of its tile", () => {
    expect(toCandidates([ref("a", 2, 3)])).toEqual([{ ref: ref("a", 2, 3), x: 40, y: 56 }]);
  });
});

describe("refsEqual", () => {
  it("compares by id and handles null on either side", () => {
    expect(refsEqual(ref("a"), ref("a"))).toBe(true);
    expect(refsEqual(ref("a"), ref("b"))).toBe(false);
    expect(refsEqual(null, null)).toBe(true);
    expect(refsEqual(ref("a"), null)).toBe(false);
    expect(refsEqual(null, ref("a"))).toBe(false);
  });
});
