"use server";

import { redirect } from "next/navigation";
import { requireUserId } from "../authz";
import { createCharacter, saveHubPosition } from "../services/characterService";
import { hubPositionSchema } from "../validation";
import type { FormState } from "./types";

/**
 * Character creation and the narrow hub-position write.
 *
 * Both derive the owner from the session — never from the form — so a crafted
 * submission cannot touch someone else's character.
 */

export async function createCharacterAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const userId = await requireUserId();

  const created = await createCharacter(userId, {
    name: String(formData.get("name") ?? ""),
    spriteKey: String(formData.get("spriteKey") ?? "") as never,
  });
  if (!created.ok) return { error: "Choose a name of 2–24 characters and a sprite." };

  redirect("/play");
}

/**
 * Persists a coarse tile position. Phase 4 owns the bridge that decides WHEN to
 * call this (debounced, a few times a minute); Phase 3 only proves the round
 * trip. There is deliberately no per-frame write path.
 */
export async function saveHubPositionAction(input: {
  tileX: number;
  tileY: number;
}): Promise<{ ok: boolean }> {
  const userId = await requireUserId();
  const parsed = hubPositionSchema.safeParse(input);
  if (!parsed.success) return { ok: false };

  const saved = await saveHubPosition(userId, parsed.data);
  return { ok: saved.ok };
}
