"use server";

import type { WorldPatch } from "@/domain/world/snapshot.types";
import { requireUserId } from "../authz";
import {
  abandonQuest,
  acceptQuest,
  completeQuest,
  trackQuest,
  type QuestResult,
} from "../services/questService";
import { questErrorMessage } from "./questMessages";
import type { ActionResult } from "./types";

/**
 * The quest mutations, as Server Actions.
 *
 * Each one derives the owner from the authenticated session and passes nothing
 * but the session's user id to the service — a crafted submission cannot name
 * someone else's character, because there is no parameter for it to name one
 * with. The client's input is narrowed to a quest id and the criteria it
 * attests to; XP, levels, ranks, idempotency keys and versions are all decided
 * on this side.
 *
 * A hidden or disabled button in the Quest Log is a rendering decision. The
 * boundary is here: every call re-validates availability and the state machine
 * inside the completion transaction, whatever the client believed.
 */

function toActionResult(result: QuestResult): ActionResult<WorldPatch> {
  if (result.ok) return { ok: true, data: result.value };
  return { ok: false, code: result.error, error: questErrorMessage(result.error) };
}

export async function acceptQuestAction(input: {
  questId: string;
}): Promise<ActionResult<WorldPatch>> {
  const userId = await requireUserId();
  return toActionResult(await acceptQuest(userId, input));
}

export async function abandonQuestAction(input: {
  questId: string;
}): Promise<ActionResult<WorldPatch>> {
  const userId = await requireUserId();
  return toActionResult(await abandonQuest(userId, input));
}

export async function trackQuestAction(input: {
  questId: string | null;
}): Promise<ActionResult<WorldPatch>> {
  const userId = await requireUserId();
  return toActionResult(await trackQuest(userId, input));
}

export async function completeQuestAction(input: {
  questId: string;
  criteriaChecked: string[];
  expectedVersion?: number;
}): Promise<ActionResult<WorldPatch>> {
  const userId = await requireUserId();
  return toActionResult(await completeQuest(userId, input));
}
