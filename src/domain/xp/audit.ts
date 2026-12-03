/**
 * Ledger ↔ projection reconciliation.
 *
 * The append-only `XpEntry` rows are the authority; `Character.totalXp`,
 * `Character.level`, `SkillMastery.xp` and `SkillMastery.rank` are projections
 * written in the same transaction. This recomputes what the projections OUGHT to
 * be, straight from the ledger sums, and reports any difference.
 *
 * It reports drift; it never repairs it. A silent self-heal would destroy the
 * evidence of the bug that caused the drift, which is the whole reason the
 * ledger exists. Integration tests run this after every progression scenario,
 * so a projection that stops matching the ledger fails CI rather than surfacing
 * as a player with the wrong level.
 */
import { levelFromXp } from "./curve";
import { rankFromXp, type SkillRank } from "./mastery";

export interface LedgerSums {
  /** SUM(amount) WHERE target = 'CHARACTER'. */
  readonly characterXp: number;
  /** SUM(amount) grouped by skillId, for every skill the ledger mentions. */
  readonly skillXp: ReadonlyMap<string, number>;
}

export interface StoredProjections {
  readonly totalXp: number;
  readonly level: number;
  readonly mastery: ReadonlyMap<string, { readonly xp: number; readonly rank: SkillRank }>;
}

export interface CharacterAudit {
  readonly ledgerXp: number;
  readonly storedXp: number;
  readonly expectedLevel: number;
  readonly storedLevel: number;
  readonly xpMatches: boolean;
  readonly levelMatches: boolean;
}

export interface SkillAudit {
  readonly skillId: string;
  readonly ledgerXp: number;
  readonly storedXp: number | null;
  readonly expectedRank: SkillRank;
  readonly storedRank: SkillRank | null;
  readonly xpMatches: boolean;
  readonly rankMatches: boolean;
  /** The ledger awarded this skill XP but no mastery row exists. */
  readonly missingRow: boolean;
  /** A mastery row exists that the ledger never awarded. */
  readonly unbacked: boolean;
}

export interface LedgerAudit {
  readonly characterId: string;
  readonly consistent: boolean;
  readonly character: CharacterAudit;
  readonly skills: readonly SkillAudit[];
  /** One readable line per discrepancy; empty when consistent. */
  readonly drift: readonly string[];
}

export function auditProgression(
  characterId: string,
  ledger: LedgerSums,
  stored: StoredProjections,
): LedgerAudit {
  const expectedLevel = levelFromXp(ledger.characterXp).level;
  const character: CharacterAudit = {
    ledgerXp: ledger.characterXp,
    storedXp: stored.totalXp,
    expectedLevel,
    storedLevel: stored.level,
    xpMatches: ledger.characterXp === stored.totalXp,
    levelMatches: expectedLevel === stored.level,
  };

  // Every skill either side knows about, so a row with no ledger backing is as
  // visible as a ledger award with no row.
  const skillIds = [...new Set([...ledger.skillXp.keys(), ...stored.mastery.keys()])].sort();
  const skills: SkillAudit[] = skillIds.map((skillId) => {
    const ledgerXp = ledger.skillXp.get(skillId) ?? 0;
    const row = stored.mastery.get(skillId);
    const expectedRank = rankFromXp(ledgerXp);
    return {
      skillId,
      ledgerXp,
      storedXp: row?.xp ?? null,
      expectedRank,
      storedRank: row?.rank ?? null,
      xpMatches: row !== undefined && row.xp === ledgerXp,
      rankMatches: row !== undefined && row.rank === expectedRank,
      missingRow: row === undefined && ledgerXp !== 0,
      unbacked: row !== undefined && !ledger.skillXp.has(skillId) && row.xp !== 0,
    };
  });

  const drift: string[] = [];
  if (!character.xpMatches) {
    drift.push(`character XP: ledger ${character.ledgerXp} vs stored ${character.storedXp}`);
  }
  if (!character.levelMatches) {
    drift.push(`character level: expected ${character.expectedLevel} vs stored ${character.storedLevel}`);
  }
  for (const skill of skills) {
    if (skill.missingRow) {
      drift.push(`skill ${skill.skillId}: ledger awarded ${skill.ledgerXp} but no mastery row`);
      continue;
    }
    if (skill.unbacked) {
      drift.push(`skill ${skill.skillId}: mastery row holds ${skill.storedXp} with no ledger rows`);
      continue;
    }
    if (!skill.xpMatches) {
      drift.push(`skill ${skill.skillId} XP: ledger ${skill.ledgerXp} vs stored ${skill.storedXp}`);
    }
    if (!skill.rankMatches) {
      drift.push(
        `skill ${skill.skillId} rank: expected ${skill.expectedRank} vs stored ${skill.storedRank}`,
      );
    }
  }

  return { characterId, consistent: drift.length === 0, character, skills, drift };
}
