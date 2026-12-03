import type { WorldSnapshot } from "@/domain/world/snapshot.types";
import { db } from "./db";
import { loadWorldFacts, toWorldSnapshot } from "./worldFacts";

/**
 * The snapshot adapter.
 *
 * Both the read path and the mutation path go through `loadWorldFacts`, so the
 * availability the Quest Log renders is the availability the completion
 * transaction re-checks — there is no second query that could disagree.
 */
export async function buildWorldSnapshot(userId: string): Promise<WorldSnapshot | null> {
  const facts = await loadWorldFacts(db, userId);
  return facts ? toWorldSnapshot(facts) : null;
}
