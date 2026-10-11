import { describe, expect, it } from "vitest";
import {
  availabilityEquals,
  describeAvailability,
  describeUnmet,
  diffAvailability,
  evaluateAll,
  evaluateAvailability,
  isAvailable,
  isEdgeSatisfied,
  isGroupSatisfied,
  type Availability,
  type EvaluationContext,
  type PrereqGroup,
  type QuestNode,
} from "./availability";
import type { SkillRank } from "../xp/mastery";

const quest = (id: string, prereqGroups: PrereqGroup[] = []): QuestNode => ({
  id,
  key: id,
  title: id.toUpperCase(),
  prereqGroups,
});

const context = (completed: string[] = [], mastery: Array<[string, SkillRank]> = []): EvaluationContext => ({
  completedQuestIds: new Set(completed),
  masteryBySkillId: new Map(mastery),
  questTitles: new Map([
    ["q1", "Variables & Types"],
    ["q2", "Conditionals"],
    ["q3", "Loops"],
    ["q4", "Functions"],
  ]),
});

const andGroup: PrereqGroup = {
  id: "g-and",
  requireCount: 2,
  edges: [{ requiresQuestId: "q1" }, { requiresQuestId: "q2" }],
};
const orGroup: PrereqGroup = {
  id: "g-or",
  requireCount: 1,
  edges: [{ requiresQuestId: "q1" }, { requiresQuestId: "q2" }, { requiresQuestId: "q3" }],
};
const kOfNGroup: PrereqGroup = {
  id: "g-k",
  requireCount: 2,
  label: "Clear any two trials",
  edges: [{ requiresQuestId: "q1" }, { requiresQuestId: "q2" }, { requiresQuestId: "q3" }, { requiresQuestId: "q4" }],
};
const singleGroup: PrereqGroup = { id: "g-one", requireCount: 1, edges: [{ requiresQuestId: "q1" }] };

describe("root quests", () => {
  it("is AVAILABLE with no prerequisite groups", () => {
    expect(evaluateAvailability(quest("root"), context())).toEqual({ kind: "AVAILABLE" });
    expect(isAvailable(evaluateAvailability(quest("root"), context()))).toBe(true);
  });

  it("treats a requireCount of 0 as no requirement", () => {
    const group: PrereqGroup = { id: "g0", requireCount: 0, edges: [{ requiresQuestId: "q1" }] };
    expect(isGroupSatisfied(group, context())).toBe(true);
    expect(evaluateAvailability(quest("x", [group]), context()).kind).toBe("AVAILABLE");
  });

  it("counts satisfied edges against requireCount", () => {
    const group: PrereqGroup = {
      id: "g2",
      requireCount: 2,
      edges: [{ requiresQuestId: "q1" }, { requiresQuestId: "q2" }],
    };
    expect(isGroupSatisfied(group, context([]))).toBe(false);
    expect(isGroupSatisfied(group, context(["q1"]))).toBe(false);
    expect(isGroupSatisfied(group, context(["q1", "q2"]))).toBe(true);
  });
});

describe("AND groups", () => {
  it("is LOCKED until every edge is satisfied", () => {
    expect(evaluateAvailability(quest("x", [andGroup]), context([])).kind).toBe("LOCKED");
    expect(evaluateAvailability(quest("x", [andGroup]), context(["q1"])).kind).toBe("LOCKED");
    expect(evaluateAvailability(quest("x", [andGroup]), context(["q1", "q2"])).kind).toBe("AVAILABLE");
  });

  it("reports how many of the group are done", () => {
    const availability = evaluateAvailability(quest("x", [andGroup]), context(["q1"]));
    expect(availability).toEqual({
      kind: "LOCKED",
      unmet: [
        {
          kind: "GROUP",
          groupId: "g-and",
          label: null,
          needed: 2,
          have: 1,
          options: [
            { questId: "q1", title: "Variables & Types" },
            { questId: "q2", title: "Conditionals" },
          ],
        },
      ],
    });
  });
});

describe("OR groups", () => {
  it("unlocks on any single edge", () => {
    expect(evaluateAvailability(quest("x", [orGroup]), context([])).kind).toBe("LOCKED");
    for (const completed of ["q1", "q2", "q3"]) {
      expect(evaluateAvailability(quest("x", [orGroup]), context([completed])).kind, completed).toBe("AVAILABLE");
    }
  });
});

describe("k-of-n groups", () => {
  it.each([
    [[], "LOCKED"],
    [["q1"], "LOCKED"],
    [["q1", "q2"], "AVAILABLE"],
    [["q1", "q2", "q3"], "AVAILABLE"],
  ] as const)("with %p completed it is %s", (completed, expected) => {
    expect(evaluateAvailability(quest("x", [kOfNGroup]), context([...completed])).kind).toBe(expected);
  });

  it("keeps the group label for the UI", () => {
    const availability = evaluateAvailability(quest("x", [kOfNGroup]), context(["q1"]));
    expect(availability.kind === "LOCKED" && availability.unmet[0]).toMatchObject({
      kind: "GROUP",
      label: "Clear any two trials",
      needed: 2,
      have: 1,
    });
  });

  it("surfaces an unsatisfiable group rather than hiding it", () => {
    const impossible: PrereqGroup = { id: "g-bad", requireCount: 3, edges: [{ requiresQuestId: "q1" }] };
    const availability = evaluateAvailability(quest("x", [impossible]), context(["q1"]));
    expect(availability.kind === "LOCKED" && availability.unmet[0]).toMatchObject({ needed: 3, have: 1 });
  });

  it("locks a group with no edges at all", () => {
    const empty: PrereqGroup = { id: "g-empty", requireCount: 1, edges: [] };
    expect(evaluateAvailability(quest("x", [empty]), context()).kind).toBe("LOCKED");
  });
});

describe("single-edge groups name the specific requirement", () => {
  it("reports the quest, with its title", () => {
    expect(evaluateAvailability(quest("x", [singleGroup]), context())).toEqual({
      kind: "LOCKED",
      unmet: [{ kind: "QUEST", questId: "q1", title: "Variables & Types" }],
    });
  });

  it("falls back to the id when no title is known", () => {
    const availability = evaluateAvailability(quest("x", [singleGroup]), {
      completedQuestIds: new Set(),
    });
    expect(availability.kind === "LOCKED" && availability.unmet[0]).toMatchObject({ title: "q1" });
  });
});

describe("skill-rank prerequisites", () => {
  const skillGroup: PrereqGroup = {
    id: "g-skill",
    requireCount: 1,
    edges: [{ requiresSkillId: "python", requiresRank: "ADEPT" }],
  };

  it("is satisfied by an equal or higher rank", () => {
    expect(evaluateAvailability(quest("x", [skillGroup]), context([], [["python", "ADEPT"]])).kind).toBe("AVAILABLE");
    expect(evaluateAvailability(quest("x", [skillGroup]), context([], [["python", "MASTER"]])).kind).toBe("AVAILABLE");
  });

  it("reports the shortfall with both ranks", () => {
    const availability = evaluateAvailability(quest("x", [skillGroup]), context([], [["python", "APPRENTICE"]]));
    expect(availability).toEqual({
      kind: "LOCKED",
      unmet: [{ kind: "SKILL_RANK", skillId: "python", needed: "ADEPT", have: "APPRENTICE" }],
    });
  });

  it("treats an untracked skill as NOVICE", () => {
    const availability = evaluateAvailability(quest("x", [skillGroup]), context());
    expect(availability.kind === "LOCKED" && availability.unmet[0]).toMatchObject({ have: "NOVICE" });
  });

  it("works with no mastery map at all", () => {
    const availability = evaluateAvailability(quest("x", [skillGroup]), { completedQuestIds: new Set() });
    expect(availability.kind === "LOCKED" && availability.unmet[0]).toMatchObject({
      kind: "SKILL_RANK",
      have: "NOVICE",
    });
  });

  it("counts a skill edge inside a larger group", () => {
    const mixedGroup: PrereqGroup = {
      id: "g-mixed",
      requireCount: 2,
      edges: [{ requiresQuestId: "q1" }, { requiresSkillId: "python", requiresRank: "ADEPT" }],
    };
    expect(evaluateAvailability(quest("x", [mixedGroup]), context(["q1"], [["python", "ADEPT"]])).kind).toBe(
      "AVAILABLE",
    );
    const locked = evaluateAvailability(quest("x", [mixedGroup]), context(["q1"]));
    expect(locked.kind === "LOCKED" && locked.unmet[0]).toMatchObject({ kind: "GROUP", have: 1, needed: 2 });
  });
});

describe("mixed groups (AND of ORs)", () => {
  it("requires every group independently", () => {
    const mixed = quest("x", [orGroup, singleGroup]);
    expect(evaluateAvailability(mixed, context(["q2"])).kind).toBe("LOCKED");
    expect(evaluateAvailability(mixed, context(["q1"])).kind).toBe("AVAILABLE");
  });

  it("lists one unmet entry per unsatisfied group, in declaration order", () => {
    const mixed = quest("x", [singleGroup, kOfNGroup]);
    const availability = evaluateAvailability(mixed, context([]));
    expect(availability.kind === "LOCKED" && availability.unmet.map((entry) => entry.kind)).toEqual([
      "QUEST",
      "GROUP",
    ]);
  });
});

describe("isEdgeSatisfied", () => {
  it("never silently satisfies a malformed edge", () => {
    expect(isEdgeSatisfied({}, context(["q1"]))).toBe(false);
    expect(isEdgeSatisfied({ requiresSkillId: "python" }, context())).toBe(false);
    expect(isEdgeSatisfied({ requiresQuestId: "" }, context())).toBe(false);
  });

  it("falls back to a GROUP description for a malformed single edge", () => {
    const malformed: PrereqGroup = { id: "g-bad", requireCount: 1, edges: [{}] };
    const availability = evaluateAvailability(quest("x", [malformed]), context());
    expect(availability.kind === "LOCKED" && availability.unmet[0]).toMatchObject({ kind: "GROUP", options: [] });
  });
});

describe("evaluateAll", () => {
  it("evaluates every quest once", () => {
    const quests = [quest("a"), quest("b", [singleGroup])];
    const result = evaluateAll(quests, context());
    expect([...result.keys()]).toEqual(["a", "b"]);
    expect(result.get("a")?.kind).toBe("AVAILABLE");
    expect(result.get("b")?.kind).toBe("LOCKED");
  });
});

describe("availabilityEquals and diffAvailability", () => {
  const locked = (title: string): Availability => ({
    kind: "LOCKED",
    unmet: [{ kind: "QUEST", questId: "q1", title }],
  });

  it("compares by value, including the reasons", () => {
    expect(availabilityEquals({ kind: "AVAILABLE" }, { kind: "AVAILABLE" })).toBe(true);
    expect(availabilityEquals(locked("A"), locked("A"))).toBe(true);
    expect(availabilityEquals(locked("A"), locked("B"))).toBe(false);
    expect(availabilityEquals({ kind: "AVAILABLE" }, locked("A"))).toBe(false);
  });

  it("reports only quests whose availability moved", () => {
    const before = new Map<string, Availability>([
      ["a", { kind: "AVAILABLE" }],
      ["b", locked("A")],
    ]);
    const after = new Map<string, Availability>([
      ["a", { kind: "AVAILABLE" }],
      ["b", { kind: "AVAILABLE" }],
    ]);
    expect(diffAvailability(before, after)).toEqual([{ questId: "b", availability: { kind: "AVAILABLE" } }]);
  });

  it("includes quests that are new since the previous evaluation", () => {
    expect(diffAvailability(new Map(), new Map([["c", { kind: "AVAILABLE" } as Availability]]))).toEqual([
      { questId: "c", availability: { kind: "AVAILABLE" } },
    ]);
  });

  it("returns nothing when nothing changed", () => {
    const map = new Map<string, Availability>([["a", locked("A")]]);
    expect(diffAvailability(map, map)).toEqual([]);
  });
});

describe("readable lock reasons", () => {
  it("describes each requirement in the Guild's words", () => {
    expect(describeUnmet({ kind: "QUEST", questId: "q1", title: "Variables & Types" })).toBe(
      "Complete “Variables & Types”",
    );
    expect(describeUnmet({ kind: "SKILL_RANK", skillId: "python", needed: "ADEPT", have: "NOVICE" })).toContain(
      "Reach ADEPT",
    );
    expect(
      describeUnmet({
        kind: "GROUP",
        groupId: "g",
        label: "Clear any two trials",
        needed: 2,
        have: 1,
        options: [
          { questId: "q1", title: "A" },
          { questId: "q2", title: "B" },
        ],
      }),
    ).toBe("Clear any two trials: Complete any 2 of 2 (1 done)");
  });

  it("describes a whole availability, and says nothing when available", () => {
    expect(describeAvailability({ kind: "AVAILABLE" })).toEqual([]);
    expect(describeAvailability(evaluateAvailability(quest("x", [singleGroup]), context()))).toEqual([
      "Complete “Variables & Types”",
    ]);
  });

  it("omits the scope when a group has no quest options", () => {
    expect(
      describeUnmet({ kind: "GROUP", groupId: "g", label: null, needed: 1, have: 0, options: [] }),
    ).toBe("Complete any 1 (0 done)");
  });
});
