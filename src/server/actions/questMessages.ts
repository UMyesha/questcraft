import type { QuestServiceError } from "../services/questService";

/**
 * What the player reads when a mutation is refused.
 *
 * In the Guild's voice, and deliberately free of any database detail — a
 * serialization failure or a unique violation is never something a player
 * should see the shape of. Kept out of the "use server" module, which may only
 * export async functions.
 */
export const QUEST_ERROR_MESSAGES: Readonly<Record<QuestServiceError, string>> = {
  E_LOCKED: "That quest is still sealed.",
  E_TERMINAL: "That quest is already cleared.",
  E_NOT_STARTED: "Accept the quest at the board before turning it in.",
  E_NOT_ACCEPTED: "You have not accepted that quest.",
  E_CRITERIA_INCOMPLETE: "Every requirement must be met before you turn this in.",
  E_CAMPAIGN_INACTIVE: "This campaign is closed.",
  E_INVALID_INPUT: "The Guild could not read that request.",
  E_NO_CHARACTER: "No character of yours walks this world yet.",
  E_QUEST_NOT_FOUND: "No such quest hangs on this board.",
  E_VERSION_CONFLICT: "The board changed while you read it. Open it again.",
  E_RETRY_EXHAUSTED: "The Guild is busy. Try that once more.",
};

export function questErrorMessage(code: QuestServiceError): string {
  return QUEST_ERROR_MESSAGES[code] ?? "The Guild refused that.";
}
