import { toQuestSnapshot, type QuestFacts, type QuestDerivationContext } from "./questFields";
import type { QuestSnapshot } from "./snapshot.types";

/**
 * Test fixtures for quest snapshots.
 *
 * Deliberately built through `toQuestSnapshot` rather than by writing the
 * affordance booleans out by hand: a test that asserts `canComplete` must be
 * reading the state machine's answer, not a value the test author chose. It
 * also means adding a field to the contract does not require editing every
 * fixture.
 *
 * Lives in src/domain because it produces nothing but domain data, and is
 * excluded from the domain coverage gate as test support.
 */
export function questSnapshot(
  facts: Partial<QuestFacts> & Pick<QuestFacts, "questId">,
  context: Partial<QuestDerivationContext> = {},
): QuestSnapshot {
  return toQuestSnapshot(
    {
      title: facts.questId,
      kind: "STANDARD",
      regionId: "r1",
      progress: null,
      availability: { kind: "AVAILABLE" },
      acceptanceCriteria: [],
      ...facts,
    },
    { campaignStatus: "ACTIVE", trackedQuestId: null, ...context },
  );
}
