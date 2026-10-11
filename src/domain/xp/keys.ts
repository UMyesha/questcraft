/**
 * Idempotency-key derivation.
 *
 * Keys are derived SERVER-SIDE from identifiers the client cannot choose, and the
 * database enforces them with a unique constraint. An application-level "have we
 * already awarded this?" read would be a TOCTOU race: two concurrent requests
 * both read "no" and both insert.
 *
 * Quest keys are derived from the quest PROGRESS id, not the quest id: a future
 * un-complete/re-complete cycle creates a new progress row and may legitimately
 * re-award, while a double-submit of the same completion cannot.
 */

export interface QuestCompletionKeys {
  readonly character: string;
  readonly skills: ReadonlyArray<{ readonly skillId: string; readonly key: string }>;
}

function requireId(value: string, label: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${label} must be a non-empty id`);
  }
  return value;
}

export function questCharacterXpKey(questProgressId: string): string {
  return `qc:${requireId(questProgressId, "questProgressId")}:char`;
}

export function questSkillXpKey(questProgressId: string, skillId: string): string {
  return `qc:${requireId(questProgressId, "questProgressId")}:skill:${requireId(skillId, "skillId")}`;
}

/** Every key a single quest completion needs: one character award plus one per skill. */
export function questCompletionKeys(
  questProgressId: string,
  skillIds: readonly string[],
): QuestCompletionKeys {
  return {
    character: questCharacterXpKey(questProgressId),
    skills: skillIds.map((skillId) => ({ skillId, key: questSkillXpKey(questProgressId, skillId) })),
  };
}

export function chainCompletionKey(chainId: string): string {
  return `chain:${requireId(chainId, "chainId")}`;
}

export function regionCompletionKey(regionId: string): string {
  return `region:${requireId(regionId, "regionId")}`;
}

export function campaignCompletionKey(campaignId: string): string {
  return `campaign:${requireId(campaignId, "campaignId")}`;
}
