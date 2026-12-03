"use client";

import { useState } from "react";
import { describeAvailability } from "@/domain/quests/availability";
import type { QuestDisplayState } from "@/domain/quests/view";
import type { QuestSnapshot, RegionSnapshot } from "@/domain/world/snapshot.types";

/**
 * The Quest Log — now a board you can act on.
 *
 * Every value still comes from the server-built snapshot: the display state,
 * the reason a quest is sealed, and WHICH CONTROLS EXIST are all produced by
 * the domain engine (`toQuestView` asks the state machine itself) and never
 * recomputed here. This component decides layout, not permission.
 *
 * The mutations arrive as callbacks rather than imports, for two reasons: the
 * panel stays renderable in a plain unit test without dragging in a server
 * action, and the one place that knows how to apply a patch stays the one place
 * that does it.
 *
 * A hidden button is never the boundary. The server re-validates availability,
 * the transition and the criteria inside its transaction regardless of what was
 * on screen.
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

export interface QuestControls {
  /** The quest a request is in flight for; its row is locked while it is. */
  readonly pendingQuestId: string | null;
  readonly onAccept: (questId: string) => void;
  readonly onAbandon: (questId: string) => void;
  readonly onTrack: (questId: string | null) => void;
  readonly onComplete: (questId: string, criteriaChecked: string[]) => void;
}

export function QuestStateBadge({ state }: { state: QuestDisplayState }) {
  return (
    <span className={STATE_CLASS[state]} data-state={state}>
      {STATE_LABELS[state]}
    </span>
  );
}

function PixelButton({
  label,
  onClick,
  disabled,
  tone,
  testId,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: "primary" | "quiet";
  testId: string;
}) {
  return (
    <button
      type="button"
      className={`qc-btn${tone === "primary" ? " qc-btn--primary" : ""}${tone === "quiet" ? " qc-btn--quiet" : ""}`}
      onClick={onClick}
      disabled={disabled ?? false}
      data-testid={testId}
    >
      {label}
    </button>
  );
}

/** The acceptance-criteria checklist, local to a row until it is turned in. */
function CriteriaChecklist({
  quest,
  controls,
}: {
  quest: QuestSnapshot;
  controls: QuestControls;
}) {
  const [checked, setChecked] = useState<readonly string[]>([]);
  const toggle = (criterion: string) =>
    setChecked((current) =>
      current.includes(criterion)
        ? current.filter((entry) => entry !== criterion)
        : [...current, criterion],
    );

  const allChecked = quest.acceptanceCriteria.every((criterion) => checked.includes(criterion));
  const busy = controls.pendingQuestId !== null;

  return (
    <div className="qc-criteria" data-testid={`criteria-${quest.questId}`}>
      <ul className="qc-criteria__list">
        {quest.acceptanceCriteria.map((criterion) => (
          <li key={criterion} className="qc-criteria__item">
            <label>
              <input
                type="checkbox"
                checked={checked.includes(criterion)}
                onChange={() => toggle(criterion)}
                disabled={busy}
                data-testid={`criterion-${quest.questId}`}
              />
              <span>{criterion}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="qc-quest__controls">
        <PixelButton
          label="COMPLETE"
          tone="primary"
          testId={`complete-${quest.questId}`}
          onClick={() => controls.onComplete(quest.questId, [...checked])}
          disabled={busy || !allChecked}
        />
        {quest.canAbandon && (
          <PixelButton
            label="ABANDON"
            tone="quiet"
            testId={`abandon-${quest.questId}`}
            onClick={() => controls.onAbandon(quest.questId)}
            disabled={busy}
          />
        )}
        {!quest.isTracked && (
          <PixelButton
            label="TRACK"
            tone="quiet"
            testId={`track-${quest.questId}`}
            onClick={() => controls.onTrack(quest.questId)}
            disabled={busy}
          />
        )}
      </div>
      {!allChecked && (
        <p className="qc-criteria__hint">Every requirement must be met before you turn this in.</p>
      )}
    </div>
  );
}

export function QuestRow({
  quest,
  controls,
}: {
  quest: QuestSnapshot;
  controls?: QuestControls;
}) {
  const reasons = describeAvailability(quest.availability);
  // Boss quests are announced as trials — unless the author already said so, in
  // which case prefixing would read "TRIAL: Trial: Build a CLI Adventure".
  const announceTrial = quest.kind === "BOSS" && !/^trial\b/i.test(quest.title);
  const busy = controls?.pendingQuestId !== null && controls?.pendingQuestId !== undefined;

  return (
    <li
      className="qc-quest"
      data-quest-id={quest.questId}
      data-state={quest.displayState}
      data-kind={quest.kind}
      data-tracked={quest.isTracked ? "true" : "false"}
    >
      <div className="qc-quest__line">
        <span className="qc-quest__title">
          {announceTrial ? "TRIAL: " : ""}
          {quest.title}
          {quest.isTracked && <span className="qc-quest__tracked"> ◆ TRACKED</span>}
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

      {/* Controls exist only where the engine says the transition is legal. */}
      {controls && (quest.canStart || quest.canResume) && (
        <div className="qc-quest__controls">
          <PixelButton
            label={quest.canResume ? "RESUME" : "ACCEPT"}
            tone="primary"
            testId={`accept-${quest.questId}`}
            onClick={() => controls.onAccept(quest.questId)}
            disabled={busy}
          />
        </div>
      )}

      {controls && quest.canComplete && <CriteriaChecklist quest={quest} controls={controls} />}
    </li>
  );
}

export function QuestLogPanel({
  quests,
  regions,
  controls,
}: {
  quests: readonly QuestSnapshot[];
  regions: readonly RegionSnapshot[];
  controls?: QuestControls;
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
                <QuestRow
                  key={quest.questId}
                  quest={quest}
                  {...(controls ? { controls } : {})}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
