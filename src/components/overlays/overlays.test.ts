import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Availability } from "@/domain/quests/availability";
import { questSnapshot } from "@/domain/world/fixtures";
import type { QuestFacts } from "@/domain/world/questFields";
import type { WorldSnapshot } from "@/domain/world/snapshot.types";
import { INTERACTABLE_KINDS } from "@/game/bridge/types";
import { OVERLAY_TITLES, OverlayBody } from "./OverlayBody";
import { QuestLogPanel, type QuestControls } from "./QuestLogPanel";
import {
  BossTrialsPanel,
  CampaignStatusPanel,
  CharacterSheetPanel,
  RegionMapPanel,
  SkillsPanel,
} from "./panels";

/**
 * Overlays render to static markup — no browser, no RTL, no JSX transform.
 * They are pure functions of the server-built snapshot, which is exactly what
 * makes that possible.
 */
const LOCKED: Availability = {
  kind: "LOCKED",
  unmet: [{ kind: "QUEST", questId: "q1", title: "Variables & Types" }],
};

const quest = (facts: Partial<QuestFacts> & Pick<QuestFacts, "questId">) =>
  questSnapshot(facts, { campaignStatus: "ACTIVE", trackedQuestId: "q2" });

const snapshot: WorldSnapshot = {
  revision: 0,
  character: { id: "c1", name: "Nin", level: 3, totalXp: 450, trackedQuestId: "q2", hubTileX: 20, hubTileY: 18 },
  campaign: { id: "camp1", title: "The Python Path", status: "ACTIVE" },
  quests: [
    quest({ questId: "q1", title: "Variables & Types", progress: "COMPLETED" }),
    quest({ questId: "q2", title: "Loops", progress: "IN_PROGRESS", acceptanceCriteria: ["Write a loop", "Run it"] }),
    quest({ questId: "q3", title: "Build a CLI Adventure", kind: "BOSS", availability: LOCKED }),
    quest({ questId: "q4", title: "Lists", regionId: "r2" }),
    quest({ questId: "q5", title: "Abandoned Road", regionId: "r2", progress: "ABANDONED" }),
  ],
  regions: [
    { id: "r1", title: "Forgotten Syntax", orderIndex: 0, unlocked: true },
    { id: "r2", title: "Data Caverns", orderIndex: 1, unlocked: false },
  ],
  skills: [
    { id: "s1", name: "Serpent Syntax", tier: 0, unlocked: true },
    { id: "s2", name: "Vessel Lore", tier: 1, unlocked: false },
  ],
  mastery: [{ skillId: "s1", xp: 950, rank: "ADEPT" }],
  unlockedRegionIds: ["r1"],
  unlockedSkillIds: ["s1"],
};

const render = (element: ReactElement): string => renderToStaticMarkup(element);

describe("QuestLogPanel", () => {
  const markup = render(
    createElement(QuestLogPanel, { quests: snapshot.quests, regions: snapshot.regions }),
  );

  it("shows the real campaign's quests, grouped by region", () => {
    expect(markup).toContain("Forgotten Syntax");
    expect(markup).toContain("Data Caverns");
    expect(markup).toContain("Variables &amp; Types");
    expect(markup).toContain("Lists");
  });

  it("uses the in-world vocabulary for every state", () => {
    for (const state of ["SEALED", "READY", "ACCEPTED", "CLEARED", "FORSAKEN"]) {
      expect(markup, state).toContain(`data-state="${state}"`);
    }
    // Never the word "task".
    expect(markup.toLowerCase()).not.toContain("task");
  });

  it("shows the domain's readable reason on a sealed quest", () => {
    // Not recomputed in React: this string comes from describeAvailability.
    expect(markup).toContain("Complete “Variables &amp; Types”");
  });

  it("marks boss quests as trials", () => {
    expect(markup).toContain("TRIAL: ");
  });

  it("offers no mutation controls in Phase 4", () => {
    expect(markup).not.toContain("<button");
  });

  it("handles a world with no campaign", () => {
    expect(render(createElement(QuestLogPanel, { quests: [], regions: [] }))).toContain("Guild Master");
  });
});

describe("QuestLogPanel controls", () => {
  const controls: QuestControls = {
    pendingQuestId: null,
    onAccept: () => {},
    onAbandon: () => {},
    onTrack: () => {},
    onComplete: () => {},
  };

  const withControls = (facts: Parameters<typeof quest>[0], campaignStatus: "ACTIVE" | "COMPLETED" = "ACTIVE") =>
    render(
      createElement(QuestLogPanel, {
        quests: [questSnapshot(facts, { campaignStatus, trackedQuestId: "q2" })],
        regions: [{ id: "r1", title: "Forgotten Syntax", orderIndex: 0, unlocked: true }],
        controls,
      }),
    );

  it("offers ACCEPT on a quest the engine says is startable", () => {
    const markup = withControls({ questId: "ready", title: "Lists" });
    expect(markup).toContain('data-testid="accept-ready"');
    expect(markup).toContain("ACCEPT");
  });

  it("offers nothing at all on a sealed quest", () => {
    const markup = withControls({ questId: "sealed", availability: LOCKED });
    expect(markup).not.toContain("<button");
  });

  it("offers nothing on a cleared quest — COMPLETED is terminal", () => {
    const markup = withControls({ questId: "done", progress: "COMPLETED" });
    expect(markup).not.toContain("<button");
  });

  it("offers RESUME, not ACCEPT, on an abandoned quest", () => {
    const markup = withControls({ questId: "gone", progress: "ABANDONED" });
    expect(markup).toContain('data-testid="accept-gone"');
    expect(markup).toContain("RESUME");
    expect(markup).not.toContain(">ACCEPT<");
  });

  it("offers the criteria checklist, COMPLETE, ABANDON and TRACK once accepted", () => {
    const markup = withControls({
      questId: "mine",
      progress: "IN_PROGRESS",
      acceptanceCriteria: ["Write a loop", "Run it"],
    });
    expect(markup).toContain('data-testid="criteria-mine"');
    expect(markup).toContain("Write a loop");
    expect(markup).toContain('data-testid="complete-mine"');
    expect(markup).toContain('data-testid="abandon-mine"');
    expect(markup).toContain('data-testid="track-mine"');
  });

  /** The opening tag of one button, whatever order React emitted attributes in. */
  const buttonTag = (markup: string, testId: string): string =>
    new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>`).exec(markup)?.[0] ?? "";

  it("starts with COMPLETE disabled, because nothing has been attested yet", () => {
    const markup = withControls({
      questId: "mine",
      progress: "IN_PROGRESS",
      acceptanceCriteria: ["Write a loop"],
    });
    // The server re-checks regardless; this is so the player is told why.
    expect(buttonTag(markup, "complete-mine")).toContain("disabled");
    expect(markup).toContain("Every requirement must be met");
  });

  it("enables COMPLETE immediately for a quest with no criteria to attest", () => {
    const markup = withControls({ questId: "mine", progress: "IN_PROGRESS", acceptanceCriteria: [] });
    expect(buttonTag(markup, "complete-mine")).not.toContain("disabled");
  });

  it("marks the tracked quest and does not offer to track it again", () => {
    const markup = withControls({ questId: "q2", progress: "IN_PROGRESS" });
    expect(markup).toContain('data-tracked="true"');
    expect(markup).toContain("TRACKED");
    expect(markup).not.toContain('data-testid="track-q2"');
  });

  it("offers nothing once the campaign is closed", () => {
    // The state machine denies every transition for a non-ACTIVE campaign, so
    // no amount of rendering can produce a control here.
    const markup = withControls({ questId: "ready" }, "COMPLETED");
    expect(markup).not.toContain("<button");
  });

  it("locks every row while a request is in flight", () => {
    const markup = render(
      createElement(QuestLogPanel, {
        quests: [questSnapshot({ questId: "a" }), questSnapshot({ questId: "b" })],
        regions: [{ id: "r1", title: "Region", orderIndex: 0, unlocked: true }],
        controls: { ...controls, pendingQuestId: "a" },
      }),
    );
    expect(markup.match(/disabled/g) ?? []).toHaveLength(2);
  });

  it("renders no controls at all without them — the Phase 4 read-only view", () => {
    const markup = render(
      createElement(QuestLogPanel, { quests: snapshot.quests, regions: snapshot.regions }),
    );
    expect(markup).not.toContain("<button");
    expect(markup).not.toContain("<input");
  });
});

describe("CharacterSheetPanel", () => {
  const markup = render(
    createElement(CharacterSheetPanel, {
      character: snapshot.character,
      mastery: snapshot.mastery,
      skills: snapshot.skills,
      quests: snapshot.quests,
    }),
  );

  it("shows identity and progression from the snapshot", () => {
    expect(markup).toContain("Nin");
    expect(markup).toContain("450 XP");
  });

  it("takes the level from the domain curve, not from a hand-rolled sum", () => {
    expect(markup).toContain('data-testid="character-level">3<');
  });

  it("names mastered skills and their rank", () => {
    expect(markup).toContain("Serpent Syntax");
    expect(markup).toContain("ADEPT");
  });

  it("names the tracked quest", () => {
    expect(markup).toContain("Loops");
  });

  it("says so plainly when nothing has been practised", () => {
    const empty = render(
      createElement(CharacterSheetPanel, {
        character: snapshot.character,
        mastery: [],
        skills: [],
        quests: [],
      }),
    );
    expect(empty).toContain("No skill has been practised yet.");
  });
});

describe("CampaignStatusPanel", () => {
  it("summarises the active campaign and its regions", () => {
    const markup = render(
      createElement(CampaignStatusPanel, {
        campaign: snapshot.campaign,
        quests: snapshot.quests,
        regions: snapshot.regions,
      }),
    );
    expect(markup).toContain("The Python Path");
    expect(markup).toContain("ACTIVE");
    expect(markup).toContain("1 of 5 cleared");
    expect(markup).toContain("Forgotten Syntax");
  });

  it("explains an empty world in the Guild's voice", () => {
    const markup = render(
      createElement(CampaignStatusPanel, { campaign: null, quests: [], regions: [] }),
    );
    expect(markup).toContain("no campaign yet");
  });
});

describe("RegionMapPanel", () => {
  it("shows which regions are open and which are sealed", () => {
    const markup = render(createElement(RegionMapPanel, { regions: snapshot.regions }));
    expect(markup).toContain("OPEN");
    expect(markup).toContain("SEALED");
    expect(markup).toContain('data-region-id="r2"');
  });

  it("orders regions by their campaign order", () => {
    const markup = render(
      createElement(RegionMapPanel, {
        regions: [
          { id: "r2", title: "Second", orderIndex: 1, unlocked: false },
          { id: "r1", title: "First", orderIndex: 0, unlocked: true },
        ],
      }),
    );
    expect(markup.indexOf("First")).toBeLessThan(markup.indexOf("Second"));
  });
});

describe("SkillsPanel", () => {
  it("lists skills with the rank the snapshot reports", () => {
    const markup = render(
      createElement(SkillsPanel, { skills: snapshot.skills, mastery: snapshot.mastery }),
    );
    expect(markup).toContain("Serpent Syntax");
    expect(markup).toContain("ADEPT");
    expect(markup).toContain("Vessel Lore");
    expect(markup).toContain("SEALED");
  });

  it("shows NOVICE for an unlocked but untrained skill", () => {
    const markup = render(
      createElement(SkillsPanel, {
        skills: [{ id: "s9", name: "Untouched", tier: 0, unlocked: true }],
        mastery: [],
      }),
    );
    expect(markup).toContain("NOVICE");
  });
});

describe("BossTrialsPanel", () => {
  it("lists only boss trials, with their lock reason", () => {
    const markup = render(createElement(BossTrialsPanel, { quests: snapshot.quests }));
    expect(markup).toContain("Build a CLI Adventure");
    expect(markup).not.toContain("Variables &amp; Types</span>");
    expect(markup).toContain("Complete “Variables &amp; Types”");
  });

  it("says so when no trial is set", () => {
    expect(render(createElement(BossTrialsPanel, { quests: [] }))).toContain("No trial has been set");
  });
});

const PANEL_MARKERS: Record<string, string> = {
  QUEST_BOARD: 'data-testid="quest-log"',
  GUILD_MASTER: 'data-testid="campaign-status"',
  ACADEMY_DOOR: 'data-testid="skills-panel"',
  WORKSHOP_DOOR: 'data-testid="boss-trials"',
  CHARACTER_MIRROR: 'data-testid="character-sheet"',
};

describe("OverlayBody mapping", () => {
  it("maps every interactable kind to its own view", () => {
    for (const kind of INTERACTABLE_KINDS) {
      expect(render(createElement(OverlayBody, { kind, snapshot })), kind).toContain(
        PANEL_MARKERS[kind] as string,
      );
    }
  });

  it("still names each panel when the world is empty", () => {
    // A character who has not been given a campaign yet still opens real
    // overlays; the marker identifies the panel, not whether it has content.
    const empty: WorldSnapshot = {
      ...snapshot,
      campaign: null,
      quests: [],
      regions: [],
      skills: [],
      mastery: [],
      unlockedRegionIds: [],
      unlockedSkillIds: [],
    };
    for (const kind of INTERACTABLE_KINDS) {
      expect(render(createElement(OverlayBody, { kind, snapshot: empty })), kind).toContain(
        PANEL_MARKERS[kind] as string,
      );
    }
  });

  it("titles every overlay in the Guild's vocabulary", () => {
    for (const kind of INTERACTABLE_KINDS) {
      expect(OVERLAY_TITLES[kind], kind).toBeTruthy();
    }
    expect(OVERLAY_TITLES.QUEST_BOARD).toBe("Quest Board");
  });
});

describe("The Guild Master", () => {
  const guild = (campaign: WorldSnapshot["campaign"]) =>
    render(createElement(OverlayBody, { kind: "GUILD_MASTER", snapshot: { ...snapshot, campaign } }));

  it("offers the forge when the character carries no campaign", () => {
    const markup = guild(null);
    expect(markup).toContain('data-testid="forge-panel"');
    expect(markup).toContain('data-testid="forge-input"');
    expect(markup).toContain("Name your ambition");
    // No spinner, and no product vocabulary.
    expect(markup).not.toMatch(/spinner|loading|\bgoal\b|\btask\b/i);
  });

  it("offers a new campaign once the last one is COMPLETED, acknowledging it", () => {
    const markup = guild({ id: "camp1", title: "The Python Path", status: "COMPLETED" });
    expect(markup).toContain('data-testid="forge-panel"');
    expect(markup).toContain("The Python Path");
  });

  it("shows standing, never a form, while a campaign is ACTIVE (INV-CAMPAIGN-3)", () => {
    const markup = guild({ id: "camp1", title: "The Python Path", status: "ACTIVE" });
    expect(markup).not.toContain("forge-panel");
    expect(markup).not.toContain("<textarea");
    expect(markup).toContain('data-testid="campaign-title"');
  });
});