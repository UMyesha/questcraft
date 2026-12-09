/**
 * Applying a WorldPatch to a WorldSnapshot — pure and idempotent.
 *
 * Idempotency is structural rather than defensive: every field is absolute and
 * every list merge is a set union, so applying the same patch twice produces a
 * byte-identical snapshot. That matters because a replayed quest completion
 * returns the same patch, and the client must not double-count it.
 *
 * The input snapshot is never mutated.
 */
import { err, ok, type Result } from "../result";
import type { CampaignStatus } from "../types";
import { refreshQuestSnapshots } from "./questFields";
import type {
  MasterySnapshot,
  QuestSnapshot,
  WorldPatch,
  WorldSnapshot,
} from "./snapshot.types";

export type WorldPatchError = "E_PATCH_CHARACTER_MISMATCH";

function mergeIds(existing: readonly string[], added: readonly string[]): string[] {
  const seen = new Set(existing);
  const merged = [...existing];
  for (const id of added) {
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push(id);
  }
  return merged;
}

function mergeQuests(
  existing: readonly QuestSnapshot[],
  patch: WorldPatch,
  campaignStatus: CampaignStatus,
  trackedQuestId: string | null,
): QuestSnapshot[] {
  const updates = new Map(patch.quests.map((entry) => [entry.questId, entry]));
  // Quests absent from the snapshot are ignored: the snapshot is authoritative
  // about which quests exist, and a patch naming an unknown one means the client
  // is stale and should refetch rather than invent a quest with no title.
  const merged = existing.map((quest) => {
    const update = updates.get(quest.questId);
    if (!update) return quest;
    return { ...quest, progress: update.progress, availability: update.availability };
  });
  // Every quest is re-derived, not only the updated ones: the tracked selection
  // and the campaign's status change what is actionable across the board.
  return refreshQuestSnapshots(merged, { campaignStatus, trackedQuestId });
}

function mergeMastery(
  existing: readonly MasterySnapshot[],
  patch: WorldPatch,
): MasterySnapshot[] {
  if (patch.mastery.length === 0) return [...existing];
  const updates = new Map(patch.mastery.map((entry) => [entry.skillId, entry]));
  const merged = existing.map((mastery) => {
    const update = updates.get(mastery.skillId);
    return update ? { skillId: mastery.skillId, xp: update.xp, rank: update.rank } : mastery;
  });
  const known = new Set(existing.map((mastery) => mastery.skillId));
  for (const entry of patch.mastery) {
    if (known.has(entry.skillId)) continue;
    merged.push({ skillId: entry.skillId, xp: entry.xp, rank: entry.rank });
  }
  return merged;
}

/**
 * Whether a patch that has just arrived should be applied.
 *
 * Absolute values make an identical replay harmless, but they do not make an
 * OLD patch harmless: a slow response from an earlier mutation, landing after a
 * newer one, would put back an older XP total, revert a quest, or — after a
 * campaign turnover — touch a campaign the player no longer has. So every patch
 * carries the character's world revision (bumped by the server in the same
 * transaction as the writes) and the campaign it belongs to:
 *
 *  - another character or another campaign → FOREIGN, dropped;
 *  - not newer than what the client has → STALE, dropped (and, since nothing is
 *    applied, nothing celebrates);
 *  - exactly one newer → APPLY;
 *  - more than one newer → the client missed an update (another tab, say):
 *    APPLY what is absolute, then RESYNC from a fresh snapshot.
 */
export type PatchDisposition = "APPLY" | "APPLY_AND_RESYNC" | "STALE" | "FOREIGN";

export function patchDisposition(snapshot: WorldSnapshot, patch: WorldPatch): PatchDisposition {
  if (snapshot.character.id !== patch.characterId) return "FOREIGN";
  if ((snapshot.campaign?.id ?? null) !== patch.campaignId) return "FOREIGN";
  if (patch.revision <= snapshot.revision) return "STALE";
  return patch.revision === snapshot.revision + 1 ? "APPLY" : "APPLY_AND_RESYNC";
}

/**
 * Whether a freshly loaded snapshot should replace the one the client holds. A
 * snapshot is a complete read, so it wins unless it is provably older than what
 * is already shown — a late load must not roll the world back.
 */
export function shouldReplaceSnapshot(current: WorldSnapshot | null, incoming: WorldSnapshot): boolean {
  if (!current) return true;
  if (current.character.id !== incoming.character.id) return true;
  return incoming.revision >= current.revision;
}

export function applyWorldPatch(
  snapshot: WorldSnapshot,
  patch: WorldPatch,
): Result<WorldSnapshot, WorldPatchError> {
  if (snapshot.character.id !== patch.characterId) return err("E_PATCH_CHARACTER_MISMATCH");

  const unlockedRegionIds = mergeIds(snapshot.unlockedRegionIds, patch.regionsUnlocked);
  const unlockedSkillIds = mergeIds(snapshot.unlockedSkillIds, patch.skillsUnlocked);
  const unlockedRegions = new Set(unlockedRegionIds);
  const unlockedSkills = new Set(unlockedSkillIds);

  const trackedQuestId =
    patch.trackedQuestId === undefined ? snapshot.character.trackedQuestId : patch.trackedQuestId;
  const campaign =
    snapshot.campaign && patch.campaignCompleted
      ? { ...snapshot.campaign, status: "COMPLETED" as const }
      : snapshot.campaign;

  return ok({
    // Never moves backwards, so applying an old patch cannot rewind the clock.
    revision: Math.max(snapshot.revision, patch.revision),
    character: {
      ...snapshot.character,
      level: patch.level.after,
      totalXp: patch.xp.total,
      trackedQuestId,
    },
    campaign,
    // No campaign means nothing is actionable; it also means there are no quests.
    quests: mergeQuests(snapshot.quests, patch, campaign?.status ?? "ARCHIVED", trackedQuestId),
    // Unlocking is monotonic, which keeps this idempotent on replay.
    regions: snapshot.regions.map((region) =>
      region.unlocked || !unlockedRegions.has(region.id) ? region : { ...region, unlocked: true },
    ),
    skills: snapshot.skills.map((skill) =>
      skill.unlocked || !unlockedSkills.has(skill.id) ? skill : { ...skill, unlocked: true },
    ),
    mastery: mergeMastery(snapshot.mastery, patch),
    unlockedRegionIds,
    unlockedSkillIds,
  });
}
