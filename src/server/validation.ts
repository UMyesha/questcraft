import { z } from "zod";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "./password";

/**
 * Input schemas for every Phase 3 entry point. Validation lives here rather than
 * in each action so the same rules apply to the UI, the auth provider and tests.
 */

export const emailSchema = z.string().trim().toLowerCase().email().max(254);

export const passwordSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(MAX_PASSWORD_LENGTH, `Password must be at most ${MAX_PASSWORD_LENGTH} characters`);

export const credentialsSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const signUpSchema = credentialsSchema.extend({
  name: z.string().trim().min(1).max(40).optional(),
});

/** The approved player sprites, all from the admitted Ninja Adventure family. */
export const PLAYER_SPRITES = ["ninja-green", "ninja-blue", "ninja-red", "ninja-yellow"] as const;
export type PlayerSprite = (typeof PLAYER_SPRITES)[number];

export const characterNameSchema = z
  .string()
  .trim()
  .min(2, "Name must be at least 2 characters")
  .max(24, "Name must be at most 24 characters");

export const createCharacterSchema = z.object({
  name: characterNameSchema,
  spriteKey: z.enum(PLAYER_SPRITES),
});

/** Hub map bounds, in tiles (public/game/maps/hub.tmj is 40x30). */
export const HUB_MAP_WIDTH = 40;
export const HUB_MAP_HEIGHT = 30;

export const hubPositionSchema = z.object({
  tileX: z.number().int().min(0).max(HUB_MAP_WIDTH - 1),
  tileY: z.number().int().min(0).max(HUB_MAP_HEIGHT - 1),
});

/*
 * Quest mutations.
 *
 * Note what is NOT here: no XP, no level, no rank, no idempotency key, no
 * version the client chose for itself. Those are server-derived, so there is no
 * schema for them to arrive through — the boundary is structural, not a check
 * someone has to remember to write.
 */
const idSchema = z.string().trim().min(1).max(64);

export const questIdSchema = z.object({ questId: idSchema });

export const trackQuestSchema = z.object({
  /** Null clears the selection. */
  questId: idSchema.nullable(),
});

/** The contract's ceiling on attested criteria per turn-in, and on each one's length. */
export const MAX_CRITERIA_CHECKED = 20;
export const MAX_CRITERION_CHARS = 200;

/**
 * Compensating control for GHSA-mrhx-c7xc-m3w5 (zod < 4.6.6, no 3.x fix).
 *
 * Zod 3 records an array's `.max()` violation and then validates EVERY element
 * anyway, allocating an issue per failing element. So `criteriaChecked` is
 * bounded here, by its `length` alone, before the schema ever sees it: an
 * oversized array is refused without reading a single element. This does not
 * patch zod; it keeps oversized collections away from it. docs/SECURITY.md.
 *
 * Returns true when the input may be handed to `completeQuestSchema`. Anything
 * that is not an oversized array (a missing field, a wrong type) is left for
 * the schema to reject in the ordinary way.
 */
export function criteriaWithinBound(input: unknown): boolean {
  if (typeof input !== "object" || input === null) return true;
  let value: unknown;
  try {
    value = (input as { readonly criteriaChecked?: unknown }).criteriaChecked;
  } catch {
    return false;
  }
  return !Array.isArray(value) || value.length <= MAX_CRITERIA_CHECKED;
}

export const completeQuestSchema = z.object({
  questId: idSchema,
  /**
   * Which acceptance criteria the player attests to; the server checks them.
   * Callers must apply {@link criteriaWithinBound} first.
   */
  criteriaChecked: z.array(z.string().min(1).max(MAX_CRITERION_CHARS)).max(MAX_CRITERIA_CHECKED).default([]),
  /**
   * The version the client last saw, for optimistic concurrency. Optional: a
   * client that omits it still cannot bypass any rule, it simply does not get
   * conflict detection.
   */
  expectedVersion: z.number().int().min(0).max(1_000_000).optional(),
});

export type SignUpInput = z.infer<typeof signUpSchema>;
export type CreateCharacterInput = z.infer<typeof createCharacterSchema>;
export type HubPositionInput = z.infer<typeof hubPositionSchema>;
export type QuestIdInput = z.infer<typeof questIdSchema>;
export type TrackQuestInput = z.infer<typeof trackQuestSchema>;
export type CompleteQuestInput = z.infer<typeof completeQuestSchema>;
