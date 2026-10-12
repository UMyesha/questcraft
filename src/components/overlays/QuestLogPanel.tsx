import { describeAvailability } from "@/domain/quests/availability";
import type { QuestSnapshot, RegionSnapshot } from "@/domain/world/snapshot.types";
import type { QuestDisplayState } from "@/domain/quests/view";

/**
 * The Quest Log, read-only in Phase 4.
 *
 * Every value comes from the server-built snapshot: the display state and the
 * reason a quest is sealed are produced by the domain engine, never recomputed
 * here. There are deliberately no accept/complete controls yet.
 */
export const STATE_LABELS: Readonly<Record<QuestDisplayState, string>> = {
  SEALED: "SEALED",
  READY: "READY",
  ACCEPTED: "ACCEPTED",
  CLEARED: "CLEARED",
  FORSAKEN: "FORSAKEN",
};

const STATE_CLASS: Readonly<Record<QuestDisplayState, string>> = {
  SEALED: "qc-badge qc-badge--sealed",
  READY: "qc-badge qc-badge--ready",
  ACCEPTED: "qc-badge qc-badge--accepted",
  CLEARED: "qc-badge qc-badge--cleared",
  FORSAKEN: "qc-badge qc-badge--forsaken",
};

export function QuestStateBadge({ state }: { state: QuestDisplayState }) {
  return (
    <span className={STATE_CLASS[state]} data-state={state}>
      {STATE_LABELS[state]}
    </span>
  );
}

export function QuestRow({ quest }: { quest: QuestSnapshot }) {
  const reasons = describeAvailability(quest.availability);
  // Boss quests are announced as trials — unless the author already said so, in
  // which case prefixing would read "TRIAL: Trial: Build a CLI Adventure".
  const announceTrial = quest.kind === "BOSS" && !/^trial\b/i.test(quest.title);
  return (
    <li
      className="qc-quest"
      data-quest-id={quest.questId}
      data-state={quest.displayState}
      data-kind={quest.kind}
    >
      <div className="qc-quest__line">
        <span className="qc-quest__title">
          {announceTrial ? "TRIAL: " : ""}
          {quest.title}
        </span>
        <QuestStateBadge state={quest.displayState} />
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
}

export function QuestLogPanel({
  quests,
  regions,
}: {
  quests: readonly QuestSnapshot[];
  regions: readonly RegionSnapshot[];
}) {
  // The testid names the panel, not its contents, so it is present either way.
  if (quests.length === 0) {
    return (
      <p className="qc-empty" data-testid="quest-log">
        The board is bare. Speak to the Guild Master to begin a campaign.
      </p>
    );
  }

  const ordered = [...regions].sort((a, b) => a.orderIndex - b.orderIndex);
  return (
    <div data-testid="quest-log">
      {ordered.map((region) => {
        const regionQuests = quests.filter((quest) => quest.regionId === region.id);
        if (regionQuests.length === 0) return null;
        return (
          <section key={region.id} className="qc-region">
            <h3 className="qc-region__title">
              {region.title}
              {!region.unlocked && <span className="qc-region__locked"> — SEALED</span>}
            </h3>
            <ul className="qc-quest-list">
              {regionQuests.map((quest) => (
                <QuestRow key={quest.questId} quest={quest} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
