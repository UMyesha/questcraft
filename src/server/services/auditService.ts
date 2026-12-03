import { auditProgression, type LedgerAudit } from "@/domain/xp/audit";
import type { SkillRank } from "@/domain/xp/mastery";
import { db } from "../db";
import { ownedCharacterWhere } from "../ownership";

/**
 * Ledger ↔ projection reconciliation.
 *
 * The append-only `XpEntry` rows are the authority; `Character.totalXp/level`
 * and `SkillMastery.xp/rank` are projections written in the same transaction.
 * This sums the ledger independently — in the database, not from anything the
 * completion service computed — and hands both sides to the pure comparison in
 * `src/domain/xp/audit.ts`.
 *
 * It reports drift and never repairs it. A silent self-heal would erase the
 * evidence of the bug that caused the drift, which is the entire reason for
 * keeping a ledger. Integration tests call this after every progression
 * scenario, so a projection that stops matching its authority fails CI instead
 * of reaching a player as the wrong level.
 */

export async function auditCharacter(characterId: string): Promise<LedgerAudit> {
  const [characterSum, skillSums, character, masteryRows] = await Promise.all([
    db.xpEntry.aggregate({
      where: { characterId, target: "CHARACTER" },
      _sum: { amount: true },
    }),
    db.xpEntry.groupBy({
      by: ["skillId"],
      where: { characterId, target: "SKILL" },
      _sum: { amount: true },
    }),
    db.character.findUnique({
      where: { id: characterId },
      select: { totalXp: true, level: true },
    }),
    db.skillMastery.findMany({
      where: { characterId },
      select: { skillId: true, xp: true, rank: true },
    }),
  ]);

  if (!character) {
    throw new Error(`auditCharacter: no character ${characterId}`);
  }

  const skillXp = new Map<string, number>();
  for (const row of skillSums) {
    // target = SKILL implies a skillId; the CHECK constraint enforces it.
    if (row.skillId === null) continue;
    skillXp.set(row.skillId, row._sum.amount ?? 0);
  }

  return auditProgression(
    characterId,
    { characterXp: characterSum._sum.amount ?? 0, skillXp },
    {
      totalXp: character.totalXp,
      level: character.level,
      mastery: new Map(
        masteryRows.map((row) => [row.skillId, { xp: row.xp, rank: row.rank as SkillRank }]),
      ),
    },
  );
}

/** The signed-in player's own audit — the shape the README screenshots. */
export async function auditOwnCharacter(userId: string): Promise<LedgerAudit | null> {
  const character = await db.character.findFirst({
    where: ownedCharacterWhere(userId),
    select: { id: true },
  });
  return character ? auditCharacter(character.id) : null;
}
