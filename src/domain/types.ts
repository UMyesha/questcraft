/**
 * Shared domain vocabulary.
 *
 * src/domain is pure: no Prisma, Phaser, React, Next, app/server/game layers, and
 * no I/O, clock, or randomness. Everything here is data and total functions, so
 * every game rule is testable without a database or a browser.
 */

export const CAMPAIGN_STATUSES = ["DRAFT", "ACTIVE", "COMPLETED", "ARCHIVED"] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

export const QUEST_DIFFICULTIES = ["TRIVIAL", "EASY", "STANDARD", "HARD", "BOSS"] as const;
export type QuestDifficulty = (typeof QUEST_DIFFICULTIES)[number];

export const QUEST_KINDS = ["STANDARD", "BOSS"] as const;
export type QuestKind = (typeof QUEST_KINDS)[number];

/**
 * PERSISTED progress states — the only values ever written to a row.
 *
 * `NOT_STARTED` is deliberately absent: it is the absence of a progress row, and
 * it exists in the domain only as `null` / the `QuestState` union. `LOCKED` and
 * `AVAILABLE` are absent too: those are derived from the prerequisite graph
 * (see quests/availability.ts) and are never progress.
 */
export const QUEST_PROGRESS_STATUSES = ["IN_PROGRESS", "COMPLETED", "ABANDONED"] as const;
export type QuestProgressStatus = (typeof QUEST_PROGRESS_STATUSES)[number];

/**
 * Ledger vocabulary. Character XP and skill XP are separate rows so each total
 * stays independently auditable: one row counting toward both would make
 * character XP unverifiable.
 */
export const XP_TARGETS = ["CHARACTER", "SKILL"] as const;
export type XpTarget = (typeof XP_TARGETS)[number];

/** Why an award happened. `CORRECTION` is the only reason a row may be negative. */
export const XP_REASONS = [
  "QUEST_COMPLETED",
  "BOSS_DEFEATED",
  "CHAIN_COMPLETED",
  "REGION_CLEARED",
  "CAMPAIGN_CLEARED",
  "CORRECTION",
] as const;
export type XpReason = (typeof XP_REASONS)[number];

/** Exhaustiveness guard: adding an enum member becomes a compile error at every switch. */
export function assertNever(value: never, message = "Unexpected value"): never {
  throw new Error(`${message}: ${JSON.stringify(value)}`);
}
