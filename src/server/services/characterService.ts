import { err, ok, type Result } from "@/domain/result";
import { db } from "../db";
import { ownedCharacterWhere } from "../ownership";
import { isUniqueViolation } from "../prismaErrors";
import {
  createCharacterSchema,
  hubPositionSchema,
  type CreateCharacterInput,
  type HubPositionInput,
} from "../validation";

/**
 * Character reads and writes. Ownership always comes from the session user id
 * passed in by the caller, and is expressed in the query's WHERE clause rather
 * than checked afterwards — so a leaked character id grants nothing.
 */

export type CreateCharacterError = "E_INVALID_INPUT";
export type HubPositionError = "E_INVALID_POSITION" | "E_NO_CHARACTER";

export interface CharacterRecord {
  readonly id: string;
  readonly name: string;
  readonly spriteKey: string;
  readonly level: number;
  readonly totalXp: number;
  readonly hubTileX: number;
  readonly hubTileY: number;
  readonly trackedQuestId: string | null;
}

const CHARACTER_FIELDS = {
  id: true,
  name: true,
  spriteKey: true,
  level: true,
  totalXp: true,
  hubTileX: true,
  hubTileY: true,
  trackedQuestId: true,
} as const;

export async function getOwnedCharacter(userId: string): Promise<CharacterRecord | null> {
  return db.character.findFirst({ where: ownedCharacterWhere(userId), select: CHARACTER_FIELDS });
}

/**
 * Creates the user's single character.
 *
 * Safe under a double submit two ways: the upsert keys on the unique userId, and
 * if two requests race past it the unique constraint rejects the loser, whose
 * result is then the winner's row. Prisma's upsert is not atomic against a
 * concurrent insert, so the catch is doing real work — the database is the
 * arbiter, not a prior read.
 */
export async function createCharacter(
  userId: string,
  input: CreateCharacterInput,
): Promise<Result<CharacterRecord, CreateCharacterError>> {
  const parsed = createCharacterSchema.safeParse(input);
  if (!parsed.success) return err("E_INVALID_INPUT");

  try {
    const character = await db.character.upsert({
      where: { userId },
      create: { userId, name: parsed.data.name, spriteKey: parsed.data.spriteKey },
      update: {},
      select: CHARACTER_FIELDS,
    });
    return ok(character);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const existing = await getOwnedCharacter(userId);
    if (!existing) throw error;
    return ok(existing);
  }
}

/**
 * Persists the coarse hub position. Phaser remains the runtime owner of
 * movement; this stores tiles, not pixels, and is called rarely.
 */
export async function saveHubPosition(
  userId: string,
  input: HubPositionInput,
): Promise<Result<CharacterRecord, HubPositionError>> {
  const parsed = hubPositionSchema.safeParse(input);
  if (!parsed.success) return err("E_INVALID_POSITION");

  // Ownership lives in the WHERE clause: another user's row cannot match.
  const updated = await db.character.updateMany({
    where: ownedCharacterWhere(userId),
    data: { hubTileX: parsed.data.tileX, hubTileY: parsed.data.tileY },
  });
  if (updated.count === 0) return err("E_NO_CHARACTER");

  const character = await getOwnedCharacter(userId);
  if (!character) return err("E_NO_CHARACTER");
  return ok(character);
}
