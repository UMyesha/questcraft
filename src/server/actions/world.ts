"use server";

import type { WorldSnapshot } from "@/domain/world/snapshot.types";
import { requireUserId } from "../authz";
import { buildWorldSnapshot } from "../snapshot";

/**
 * A fresh, authoritative read of the caller's world.
 *
 * Used when the client knows its read model is behind — after a new campaign
 * is forged, or when a patch arrives more than one revision ahead. React calls
 * this and hands the result to the store and to Phaser; Phaser never fetches.
 */
export async function loadWorldSnapshotAction(): Promise<WorldSnapshot | null> {
  const userId = await requireUserId();
  return buildWorldSnapshot(userId);
}
