import { describe, expect, it } from "vitest";
import { CUMULATIVE_XP } from "./curve";
import { auditProgression, type LedgerSums, type StoredProjections } from "./audit";
import type { SkillRank } from "./mastery";

const ledger = (characterXp: number, skills: Record<string, number> = {}): LedgerSums => ({
  characterXp,
  skillXp: new Map(Object.entries(skills)),
});

const stored = (
  totalXp: number,
  level: number,
  mastery: Record<string, { xp: number; rank: SkillRank }> = {},
): StoredProjections => ({
  totalXp,
  level,
  mastery: new Map(Object.entries(mastery)),
});

describe("auditProgression", () => {
  it("is consistent when the projections match the ledger", () => {
    const audit = auditProgression(
      "c1",
      ledger(420, { s1: 200, s2: 220 }),
      stored(420, 3, { s1: { xp: 200, rank: "NOVICE" }, s2: { xp: 220, rank: "NOVICE" } }),
    );
    expect(audit.consistent).toBe(true);
    expect(audit.drift).toEqual([]);
  });

  it("is consistent for a character who has earned nothing", () => {
    const audit = auditProgression("c1", ledger(0), stored(0, 1));
    expect(audit.consistent).toBe(true);
    expect(audit.skills).toEqual([]);
  });

  it("reports an XP projection that drifted from the ledger", () => {
    const audit = auditProgression("c1", ledger(300), stored(420, 3));
    expect(audit.consistent).toBe(false);
    expect(audit.character.xpMatches).toBe(false);
    expect(audit.drift.join("\n")).toContain("character XP: ledger 300 vs stored 420");
  });

  it("reports a stored level that does not follow from the ledger total", () => {
    const audit = auditProgression("c1", ledger(0), stored(0, 7));
    expect(audit.consistent).toBe(false);
    expect(audit.character.levelMatches).toBe(false);
    expect(audit.character.expectedLevel).toBe(1);
  });

  it("takes the expected level from the domain curve", () => {
    const atLevel5 = CUMULATIVE_XP[5] as number;
    const audit = auditProgression("c1", ledger(atLevel5), stored(atLevel5, 5));
    expect(audit.character.expectedLevel).toBe(5);
    expect(audit.consistent).toBe(true);
  });

  it("reports per-skill XP drift", () => {
    const audit = auditProgression(
      "c1",
      ledger(100, { s1: 100 }),
      stored(100, 2, { s1: { xp: 40, rank: "NOVICE" } }),
    );
    expect(audit.consistent).toBe(false);
    expect(audit.drift.join("\n")).toContain("skill s1 XP: ledger 100 vs stored 40");
  });

  it("reports a stored rank that does not follow from the skill's ledger XP", () => {
    // 900 is the ADEPT threshold; a row claiming NOVICE is drift.
    const audit = auditProgression(
      "c1",
      ledger(900, { s1: 900 }),
      stored(900, 4, { s1: { xp: 900, rank: "NOVICE" } }),
    );
    expect(audit.consistent).toBe(false);
    const skill = audit.skills[0]!;
    expect(skill.expectedRank).toBe("ADEPT");
    expect(skill.rankMatches).toBe(false);
    expect(audit.drift.join("\n")).toContain("expected ADEPT vs stored NOVICE");
  });

  it("reports a ledger award with no mastery row at all", () => {
    const audit = auditProgression("c1", ledger(60, { s1: 60 }), stored(60, 1));
    expect(audit.consistent).toBe(false);
    expect(audit.skills[0]).toMatchObject({ missingRow: true, storedXp: null, storedRank: null });
    expect(audit.drift.join("\n")).toContain("no mastery row");
  });

  it("reports a mastery row the ledger never awarded", () => {
    const audit = auditProgression(
      "c1",
      ledger(0),
      stored(0, 1, { ghost: { xp: 500, rank: "APPRENTICE" } }),
    );
    expect(audit.consistent).toBe(false);
    expect(audit.skills[0]).toMatchObject({ skillId: "ghost", unbacked: true, ledgerXp: 0 });
    expect(audit.drift.join("\n")).toContain("with no ledger rows");
  });

  it("accepts an empty mastery row the ledger has not yet awarded to", () => {
    // Rows are created on first award, but a zeroed row is not drift.
    const audit = auditProgression("c1", ledger(0), stored(0, 1, { s1: { xp: 0, rank: "NOVICE" } }));
    expect(audit.consistent).toBe(true);
  });

  it("reports every discrepancy at once rather than stopping at the first", () => {
    const audit = auditProgression(
      "c1",
      ledger(300, { s1: 100, s2: 200 }),
      stored(999, 9, { s1: { xp: 1, rank: "NOVICE" } }),
    );
    expect(audit.drift.length).toBeGreaterThanOrEqual(4);
  });

  it("lists skills in a stable order, so a drift report is diffable", () => {
    const audit = auditProgression(
      "c1",
      ledger(0, { zeta: 10, alpha: 10 }),
      stored(0, 1, { middle: { xp: 10, rank: "NOVICE" } }),
    );
    expect(audit.skills.map((skill) => skill.skillId)).toEqual(["alpha", "middle", "zeta"]);
  });

  it("never repairs anything — it only describes", () => {
    const input = stored(999, 9);
    auditProgression("c1", ledger(300), input);
    expect(input.totalXp).toBe(999);
    expect(input.level).toBe(9);
  });
});
