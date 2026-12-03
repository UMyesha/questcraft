"use client";

import { useEffect } from "react";
import { hasCelebration, levelUpIn, type WorldPatch } from "@/domain/world/snapshot.types";
import { gameEvents } from "@/game/bridge/bus";
import { lastFxKind } from "@/game/systems/patchApply";

/**
 * What the player reads while the payoff plays.
 *
 * The frozen plan wants the celebration to land BEFORE the overlay disappears,
 * which means the panel cannot keep covering the world — the floating `+XP` is
 * in the canvas. So on a successful turn-in the Quest Board gives way to this:
 * no scrim, no panel, nothing clickable, just a line at the bottom of the
 * screen while Phaser does the work above it.
 *
 * It closes when the LAST planned effect reports finished, so the timing is the
 * game's rather than a number guessed here. The timeout is a safety net for a
 * dropped frame or a backgrounded tab, never the normal path.
 */
const SAFETY_TIMEOUT_MS = 6000;

export function Celebration({ patch, onDone }: { patch: WorldPatch; onDone: () => void }) {
  const awaited = lastFxKind(patch);

  useEffect(() => {
    if (awaited === null) {
      onDone();
      return;
    }
    const unsubscribe = gameEvents.on("game:fx-finished", (event) => {
      if (event.effect === awaited) onDone();
    });
    const timer = window.setTimeout(onDone, SAFETY_TIMEOUT_MS);
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, [awaited, onDone]);

  if (!hasCelebration(patch)) return null;

  const rankUps = patch.mastery.filter((entry) => entry.rankChanged);
  return (
    <div className="qc-celebration qc-pixel" data-testid="celebration" aria-live="polite">
      <div className="qc-celebration__bar">
        {patch.xp.gained > 0 && (
          <span className="qc-celebration__xp" data-testid="celebration-xp">
            +{patch.xp.gained} XP
          </span>
        )}
        {levelUpIn(patch) && (
          <span className="qc-celebration__level" data-testid="celebration-level">
            LEVEL {patch.level.after}
          </span>
        )}
        {rankUps.map((entry) => (
          <span key={entry.skillId} className="qc-celebration__rank" data-testid="celebration-rank">
            {entry.rank}
          </span>
        ))}
        {patch.campaignCompleted && (
          <span className="qc-celebration__campaign" data-testid="celebration-campaign">
            CAMPAIGN CLEARED
          </span>
        )}
      </div>
    </div>
  );
}
