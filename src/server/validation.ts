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

export type SignUpInput = z.infer<typeof signUpSchema>;
export type CreateCharacterInput = z.infer<typeof createCharacterSchema>;
export type HubPositionInput = z.infer<typeof hubPositionSchema>;
