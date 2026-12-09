"use client";

import { loadWorldSnapshotAction } from "@/server/actions/world";
import { gameCommands } from "./bus";
import { worldStore } from "./worldStore";

/**
 * Replaces the client's read model with a fresh server snapshot.
 *
 * The store refuses a snapshot older than the one it holds, so two overlapping
 * resyncs cannot roll the world back; Phaser is told only when the store
 * actually changed. Returns whether it did.
 */
export async function resyncWorld(): Promise<boolean> {
  const snapshot = await loadWorldSnapshotAction();
  if (!snapshot) return false;
  if (!worldStore.getState().hydrate(snapshot)) return false;
  gameCommands.emit({ type: "world:snapshot", snapshot });
  return true;
}
