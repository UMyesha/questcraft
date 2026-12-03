import { describe, expect, it } from "vitest";
import {
  allCompleted,
  isCampaignComplete,
  isChainComplete,
  isRegionComplete,
} from "./completion";

const set = (...ids: string[]) => new Set(ids);

describe("allCompleted", () => {
  it("is true when every quest is in the completed set", () => {
    expect(allCompleted(["a", "b"], set("a", "b", "c"))).toBe(true);
  });

  it("is false when one is missing", () => {
    expect(allCompleted(["a", "b"], set("a"))).toBe(false);
  });

  it("is false for an empty set of quests", () => {
    // A chain with no quests, or a campaign with no bosses, is malformed — not
    // finished. Treating it as complete would award a bonus for nothing.
    expect(allCompleted([], set("a"))).toBe(false);
    expect(allCompleted([], set())).toBe(false);
  });

  it("ignores duplicates in the input", () => {
    expect(allCompleted(["a", "a"], set("a"))).toBe(true);
  });
});

describe("isChainComplete / isRegionComplete", () => {
  it("answers for the quests it is given", () => {
    expect(isChainComplete(["q1", "q2"], set("q1", "q2"))).toBe(true);
    expect(isChainComplete(["q1", "q2"], set("q1"))).toBe(false);
    expect(isRegionComplete(["q1", "q2", "boss"], set("q1", "q2", "boss"))).toBe(true);
    expect(isRegionComplete(["q1", "q2", "boss"], set("q1", "q2"))).toBe(false);
  });
});

describe("isCampaignComplete", () => {
  const bosses = ["boss-1", "boss-2", "boss-3"];

  it("needs every region's boss", () => {
    expect(isCampaignComplete(bosses, set("boss-1", "boss-2"))).toBe(false);
    expect(isCampaignComplete(bosses, set(...bosses))).toBe(true);
  });

  it("is not satisfied by ordinary quests, however many", () => {
    expect(isCampaignComplete(bosses, set("q1", "q2", "q3", "q4", "q5"))).toBe(false);
  });

  it("flips exactly once — on the last boss", () => {
    const completed = new Set<string>();
    const flips: boolean[] = [];
    for (const boss of bosses) {
      completed.add(boss);
      flips.push(isCampaignComplete(bosses, completed));
    }
    expect(flips).toEqual([false, false, true]);
  });

  it("stays true once true, so a replay sees the same answer", () => {
    expect(isCampaignComplete(bosses, set(...bosses, "extra"))).toBe(true);
  });

  it("refuses a campaign with no bosses at all", () => {
    expect(isCampaignComplete([], set())).toBe(false);
  });
});
