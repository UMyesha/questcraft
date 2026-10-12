import { describeAvailability } from "@/domain/quests/availability";
import { levelFromXp } from "@/domain/xp/curve";
import type {
  CampaignSnapshot,
  CharacterSnapshot,
  MasterySnapshot,
  QuestSnapshot,
  RegionSnapshot,
  SkillSnapshot,
} from "@/domain/world/snapshot.types";
import { QuestStateBadge } from "./QuestLogPanel";

/**
 * The remaining read-only Phase 4 views. All are pure functions of the
 * server-built snapshot, which is what makes them testable without a browser.
 */

export function CharacterSheetPanel({
  character,
  mastery,
  skills,
  quests,
}: {
  character: CharacterSnapshot;
  mastery: readonly MasterySnapshot[];
  skills: readonly SkillSnapshot[];
  quests: readonly QuestSnapshot[];
}) {
  // The domain owns the curve; this only reads what it returns.
  const level = levelFromXp(character.totalXp);
  const skillName = (skillId: string) => skills.find((skill) => skill.id === skillId)?.name ?? skillId;
  const tracked = quests.find((quest) => quest.questId === character.trackedQuestId);

  return (
    <div data-testid="character-sheet">
      <dl className="qc-stats">
        <dt>Name</dt>
        <dd data-testid="character-name">{character.name}</dd>
        <dt>Level</dt>
        <dd data-testid="character-level">{level.level}</dd>
        <dt>Experience</dt>
        <dd data-testid="character-xp">
          {character.totalXp} XP
          {level.xpForNextLevel !== null && ` — ${level.xpForNextLevel} to next`}
        </dd>
        <dt>Tracked</dt>
        <dd>{tracked ? tracked.title : "Nothing yet"}</dd>
      </dl>

      <h3 className="qc-subhead">Mastery</h3>
      {mastery.length === 0 ? (
        <p className="qc-empty">No skill has been practised yet.</p>
      ) : (
        <ul className="qc-list">
          {mastery.map((entry) => (
            <li key={entry.skillId} className="qc-list__row">
              <span>{skillName(entry.skillId)}</span>
              <span className="qc-badge qc-badge--rank">{entry.rank}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CampaignStatusPanel({
  campaign,
  quests,
  regions,
}: {
  campaign: CampaignSnapshot | null;
  quests: readonly QuestSnapshot[];
  regions: readonly RegionSnapshot[];
}) {
  if (!campaign) {
    return (
      <p className="qc-empty" data-testid="campaign-status">
        You carry no campaign yet. The Guild will draft one when you name your ambition.
      </p>
    );
  }

  const cleared = quests.filter((quest) => quest.displayState === "CLEARED").length;
  return (
    <div data-testid="campaign-status">
      <dl className="qc-stats">
        <dt>Campaign</dt>
        <dd data-testid="campaign-title">{campaign.title}</dd>
        <dt>Standing</dt>
        <dd>{campaign.status}</dd>
        <dt>Progress</dt>
        <dd>
          {cleared} of {quests.length} cleared
        </dd>
      </dl>
      <h3 className="qc-subhead">Regions</h3>
      <RegionMapPanel regions={regions} />
    </div>
  );
}

export function RegionMapPanel({ regions }: { regions: readonly RegionSnapshot[] }) {
  if (regions.length === 0)
    return (
      <p className="qc-empty" data-testid="region-map">
        No regions are charted.
      </p>
    );
  return (
    <ul className="qc-list" data-testid="region-map">
      {[...regions]
        .sort((a, b) => a.orderIndex - b.orderIndex)
        .map((region) => (
          <li key={region.id} className="qc-list__row" data-region-id={region.id}>
            <span>{region.title}</span>
            <span className={region.unlocked ? "qc-badge qc-badge--ready" : "qc-badge qc-badge--sealed"}>
              {region.unlocked ? "OPEN" : "SEALED"}
            </span>
          </li>
        ))}
    </ul>
  );
}

export function SkillsPanel({
  skills,
  mastery,
}: {
  skills: readonly SkillSnapshot[];
  mastery: readonly MasterySnapshot[];
}) {
  if (skills.length === 0)
    return (
      <p className="qc-empty" data-testid="skills-panel">
        The Academy has nothing to teach yet.
      </p>
    );
  const rankOf = (skillId: string) => mastery.find((entry) => entry.skillId === skillId)?.rank;

  return (
    <ul className="qc-list" data-testid="skills-panel">
      {[...skills]
        .sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name))
        .map((skill) => (
          <li key={skill.id} className="qc-list__row" data-skill-id={skill.id}>
            <span>
              {skill.name} <span className="qc-dim">tier {skill.tier}</span>
            </span>
            <span className={skill.unlocked ? "qc-badge qc-badge--rank" : "qc-badge qc-badge--sealed"}>
              {skill.unlocked ? (rankOf(skill.id) ?? "NOVICE") : "SEALED"}
            </span>
          </li>
        ))}
    </ul>
  );
}

export function BossTrialsPanel({ quests }: { quests: readonly QuestSnapshot[] }) {
  const trials = quests.filter((quest) => quest.kind === "BOSS");
  if (trials.length === 0) {
    return (
      <p className="qc-empty" data-testid="boss-trials">
        No trial has been set. Clear the road first.
      </p>
    );
  }

  return (
    <ul className="qc-quest-list" data-testid="boss-trials">
      {trials.map((trial) => {
        const reasons = describeAvailability(trial.availability);
        return (
          <li key={trial.questId} className="qc-quest" data-quest-id={trial.questId} data-state={trial.displayState}>
            <div className="qc-quest__line">
              <span className="qc-quest__title">{trial.title}</span>
              <QuestStateBadge state={trial.displayState} />
            </div>
            {reasons.length > 0 && (
              <ul className="qc-quest__reasons">
                {reasons.map((reason) => (
                  <li key={reason} className="qc-quest__reason">
                    {reason}
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
