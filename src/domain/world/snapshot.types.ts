/**
 * The wire contract between the engine and the client.
 *
 * A `WorldSnapshot` is everything the UI needs to draw the world; a `WorldPatch`
 * is everything that changed after one server-side mutation. Both are plain
 * serialisable data — arrays, not Maps — because they cross a network boundary.
 *
 * Every patch field is ABSOLUTE, never a delta ("total XP is now 420", not
 * "+120"). That is what makes `applyWorldPatch` idempotent: replaying a patch
 * cannot double-count.
 */
import type { Availability } from "../quests/availability";
import type { QuestDisplayState } from "../quests/view";
import type { CampaignStatus, QuestKind, QuestProgressStatus } from "../types";
import type { SkillRank } from "../xp/mastery";

export interface CharacterSnapshot {
  readonly id: string;
  readonly name: string;
  readonly level: number;
  readonly totalXp: number;
  /** A selection, not a quest state. */
  readonly trackedQuestId: string | null;
  /** Last hub position in tiles, so a returning player spawns where they left. */
  readonly hubTileX: number;
  readonly hubTileY: number;
}

export interface CampaignSnapshot {
  readonly id: string;
  readonly title: string;
  readonly status: CampaignStatus;
}

export interface QuestSnapshot {
  readonly questId: string;
  readonly title: string;
  /** BOSS marks a milestone trial; the Workshop lists these. */
  readonly kind: QuestKind;
  readonly regionId: string;
  readonly progress: QuestProgressStatus | null;
  readonly availability: Availability;
  readonly displayState: QuestDisplayState;
  /** What must be attested to turn the quest in. */
  readonly acceptanceCriteria: readonly string[];
  /*
   * Affordances, derived by the state machine itself (see world/questFields.ts).
   * They travel in the snapshot so the client can decide what to RENDER without
   * deciding what is ALLOWED — the server re-validates every one of them anyway.
   */
  readonly canStart: boolean;
  readonly canResume: boolean;
  readonly canComplete: boolean;
  readonly canAbandon: boolean;
  readonly isTracked: boolean;
}

export interface RegionSnapshot {
  readonly id: string;
  readonly title: string;
  readonly orderIndex: number;
  /** Projection of the domain's availability across the region's quests. */
  readonly unlocked: boolean;
}

export interface SkillSnapshot {
  readonly id: string;
  readonly name: string;
  readonly tier: number;
  readonly unlocked: boolean;
}

export interface MasterySnapshot {
  readonly skillId: string;
  readonly xp: number;
  readonly rank: SkillRank;
}

export interface WorldSnapshot {
  /**
   * The character's world revision when this snapshot was read. Every mutation
   * bumps it in the same transaction as its writes, so the client can tell an
   * older answer from a newer one (see `patchDisposition`).
   */
  readonly revision: number;
  readonly character: CharacterSnapshot;
  readonly campaign: CampaignSnapshot | null;
  readonly quests: readonly QuestSnapshot[];
  readonly regions: readonly RegionSnapshot[];
  readonly skills: readonly SkillSnapshot[];
  readonly mastery: readonly MasterySnapshot[];
  readonly unlockedRegionIds: readonly string[];
  readonly unlockedSkillIds: readonly string[];
}

export interface MasteryPatchEntry {
  readonly skillId: string;
  readonly xp: number;
  readonly rank: SkillRank;
  readonly rankChanged: boolean;
}

export interface QuestPatchEntry {
  readonly questId: string;
  readonly progress: QuestProgressStatus | null;
  readonly availability: Availability;
}

export interface WorldPatch {
  readonly characterId: string;
  /** The campaign this patch is about; a patch for any other campaign is foreign. */
  readonly campaignId: string | null;
  /**
   * The world revision AFTER this mutation. A replay reports the current
   * revision. The client applies a patch only if it is newer than what it has.
   */
  readonly revision: number;
  readonly xp: { readonly gained: number; readonly total: number };
  readonly level: { readonly before: number; readonly after: number };
  readonly mastery: readonly MasteryPatchEntry[];
  readonly quests: readonly QuestPatchEntry[];
  readonly regionsUnlocked: readonly string[];
  readonly skillsUnlocked: readonly string[];
  /** Omitted when unchanged; null clears the selection. */
  readonly trackedQuestId?: string | null;
  readonly campaignCompleted: boolean;
  /** True when this patch is a replay — apply the state, suppress the celebration. */
  readonly idempotent: boolean;
}

/** A patch that changes nothing, for services that must still return one. */
export function emptyPatch(
  characterId: string,
  level: number,
  totalXp: number,
  revision = 0,
  campaignId: string | null = null,
): WorldPatch {
  return {
    characterId,
    campaignId,
    revision,
    xp: { gained: 0, total: totalXp },
    level: { before: level, after: level },
    mastery: [],
    quests: [],
    regionsUnlocked: [],
    skillsUnlocked: [],
    campaignCompleted: false,
    idempotent: true,
  };
}

export function levelUpIn(patch: WorldPatch): boolean {
  return patch.level.after > patch.level.before;
}

/** Whether anything in this patch is worth celebrating on screen. */
export function hasCelebration(patch: WorldPatch): boolean {
  if (patch.idempotent) return false;
  return (
    patch.xp.gained > 0 ||
    levelUpIn(patch) ||
    patch.regionsUnlocked.length > 0 ||
    patch.skillsUnlocked.length > 0 ||
    patch.mastery.some((entry) => entry.rankChanged) ||
    patch.campaignCompleted
  );
}
