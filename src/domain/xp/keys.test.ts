import { describe, expect, it } from "vitest";
import {
  campaignCompletionKey,
  chainCompletionKey,
  questCharacterXpKey,
  questCompletionKeys,
  questSkillXpKey,
  regionCompletionKey,
} from "./keys";

describe("questCompletionKeys", () => {
  it("derives one character key and one key per skill", () => {
    expect(questCompletionKeys("qp_1", ["s_a", "s_b"])).toEqual({
      character: "qc:qp_1:char",
      skills: [
        { skillId: "s_a", key: "qc:qp_1:skill:s_a" },
        { skillId: "s_b", key: "qc:qp_1:skill:s_b" },
      ],
    });
  });

  it("is deterministic: identical inputs give byte-identical keys", () => {
    expect(questCompletionKeys("qp_1", ["s_a"])).toEqual(questCompletionKeys("qp_1", ["s_a"]));
    expect(questCharacterXpKey("qp_1")).toBe(questCharacterXpKey("qp_1"));
  });

  it("keys on the progress id, so different attempts differ", () => {
    expect(questCharacterXpKey("qp_1")).not.toBe(questCharacterXpKey("qp_2"));
  });

  it("separates character and skill awards, so the ledger stays auditable", () => {
    const keys = questCompletionKeys("qp_1", ["s_a"]);
    expect(keys.character).not.toBe(keys.skills[0]?.key);
  });

  it("gives distinct keys to every skill of one completion", () => {
    const keys = questCompletionKeys("qp_1", ["s_a", "s_b", "s_c"]);
    expect(new Set(keys.skills.map((entry) => entry.key)).size).toBe(3);
  });

  it("handles a quest that trains no skills", () => {
    expect(questCompletionKeys("qp_1", []).skills).toEqual([]);
  });

  it("rejects empty identifiers rather than minting a colliding key", () => {
    expect(() => questCharacterXpKey("")).toThrow(/questProgressId/);
    expect(() => questCharacterXpKey("   ")).toThrow(/questProgressId/);
    expect(() => questSkillXpKey("qp_1", "")).toThrow(/skillId/);
  });
});

describe("milestone keys", () => {
  it("namespaces each milestone type", () => {
    expect(chainCompletionKey("c_1")).toBe("chain:c_1");
    expect(regionCompletionKey("r_1")).toBe("region:r_1");
    expect(campaignCompletionKey("camp_1")).toBe("campaign:camp_1");
  });

  it("cannot collide across types for the same raw id", () => {
    const keys = new Set([chainCompletionKey("x"), regionCompletionKey("x"), campaignCompletionKey("x")]);
    expect(keys.size).toBe(3);
  });

  it("rejects empty identifiers", () => {
    expect(() => chainCompletionKey("")).toThrow(/chainId/);
    expect(() => regionCompletionKey("")).toThrow(/regionId/);
    expect(() => campaignCompletionKey("")).toThrow(/campaignId/);
  });
});
