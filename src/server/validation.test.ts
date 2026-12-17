import { describe, expect, it } from "vitest";
import { MAX_CRITERIA_CHECKED, MAX_CRITERION_CHARS, completeQuestSchema, criteriaWithinBound } from "./validation";

/**
 * The compensating control for GHSA-mrhx-c7xc-m3w5: an oversized
 * `criteriaChecked` is refused by its length before zod sees it.
 */

const criteria = (count: number) => Array.from({ length: count }, (_, index) => `criterion ${index}`);

/** An array that counts every element read, so "never iterated" can be asserted. */
function watchedArray(length: number): { array: unknown[]; reads: () => number } {
  let reads = 0;
  const array = new Proxy(new Array<string>(length).fill("x"), {
    get(target, property, receiver) {
      if (typeof property === "string" && /^\d+$/.test(property)) reads += 1;
      return Reflect.get(target, property, receiver) as unknown;
    },
  });
  return { array, reads: () => reads };
}

describe("criteriaWithinBound", () => {
  it("admits every size up to the contract's maximum", () => {
    for (const count of [0, 1, MAX_CRITERIA_CHECKED - 1, MAX_CRITERIA_CHECKED])
      expect(criteriaWithinBound({ questId: "q", criteriaChecked: criteria(count) }), String(count)).toBe(true);
  });

  it("refuses 21 items", () => {
    expect(criteriaWithinBound({ questId: "q", criteriaChecked: criteria(MAX_CRITERIA_CHECKED + 1) })).toBe(false);
  });

  it("refuses 100,000 items without reading a single element", () => {
    const watched = watchedArray(100_000);
    expect(criteriaWithinBound({ questId: "q", criteriaChecked: watched.array })).toBe(false);
    expect(watched.reads()).toBe(0);
  });

  it("refuses a sparse array whose length alone is huge", () => {
    const sparse: string[] = [];
    sparse.length = 2 ** 31;
    expect(criteriaWithinBound({ questId: "q", criteriaChecked: sparse })).toBe(false);
  });

  it("leaves non-oversized malformed input to the schema, which rejects it", () => {
    for (const input of [null, undefined, "q", 42, { questId: "q" }, { questId: "q", criteriaChecked: "not an array" }, { questId: "q", criteriaChecked: { length: 5 } }]) {
      expect(criteriaWithinBound(input), JSON.stringify(input)).toBe(true);
    }
    expect(completeQuestSchema.safeParse({ questId: "q", criteriaChecked: "not an array" }).success).toBe(false);
    expect(completeQuestSchema.safeParse({ questId: "q", criteriaChecked: { length: 5 } }).success).toBe(false);
  });

  it("refuses input whose criteria cannot even be read", () => {
    const hostile = Object.defineProperty({ questId: "q" }, "criteriaChecked", {
      get() {
        throw new Error("boom");
      },
    });
    expect(criteriaWithinBound(hostile)).toBe(false);
  });
});

describe("completeQuestSchema at its boundaries", () => {
  it("accepts the maximum count of maximum-length criteria", () => {
    const longest = Array.from({ length: MAX_CRITERIA_CHECKED }, (_, index) => `${index}`.padEnd(MAX_CRITERION_CHARS, "x"));
    expect(completeQuestSchema.safeParse({ questId: "q", criteriaChecked: longest }).success).toBe(true);
  });

  it("still rejects 21 criteria and an over-long criterion on its own", () => {
    expect(completeQuestSchema.safeParse({ questId: "q", criteriaChecked: criteria(MAX_CRITERIA_CHECKED + 1) }).success).toBe(false);
    expect(completeQuestSchema.safeParse({ questId: "q", criteriaChecked: ["x".repeat(MAX_CRITERION_CHARS + 1)] }).success).toBe(false);
  });
});
