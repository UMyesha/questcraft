"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { CampaignSnapshot } from "@/domain/world/snapshot.types";
import { useForge } from "./useForge";

/**
 * The Guild Master's forge: the in-world dialogue where an ambition becomes a
 * campaign. No spinner anywhere — the wait is the Guild at work: the quill
 * moves, the parchment fills with draft region names, the scribes' checks are
 * announced, and the seal stamps the title once the campaign is committed.
 *
 * Draft region names are shown under an "unsealed draft" label: they come from
 * the provider before validation and are never treated as the campaign. Every
 * string here is rendered as React text, never as HTML.
 */

const MIN = 8;
const MAX = 280;

export function ForgePanel({
  campaign,
  onReturn,
}: {
  /** null, or a COMPLETED campaign: the only states in which the forge is offered. */
  campaign: CampaignSnapshot | null;
  onReturn?: () => void;
}) {
  const { view, submit, reset } = useForge();
  const [ambition, setAmbition] = useState("");
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const returnRef = useRef<HTMLButtonElement>(null);

  // The overlay frame focuses its CLOSE button on open; move the caret into the
  // field just after, so typing goes straight to the ambition.
  useEffect(() => {
    if (view.phase !== "idle") return;
    const id = window.setTimeout(() => fieldRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [view.phase]);

  useEffect(() => {
    if (view.phase === "done") returnRef.current?.focus();
  }, [view.phase]);

  const trimmed = ambition.replace(/\s+/g, " ").trim();
  const valid = trimmed.length >= MIN && trimmed.length <= MAX;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) submit(trimmed);
  };

  const greeting = campaign
    ? `You have seen ${campaign.title} through to its end. Your deeds stay written in the Guild ledger. What will you pursue next?`
    : "Welcome, adventurer. Name your ambition, and the Guild will forge a campaign to carry you there.";

  return (
    <div data-testid="campaign-status">
      <div className="qc-forge" data-testid="forge-panel" data-phase={view.phase}>
        <div className="qc-dialogue">
          {/* eslint-disable-next-line @next/next/no-img-element -- a 38px pixel sprite, not a photo */}
          <img className="qc-dialogue__face" src="/game/forge/guild-master-faceset.png" alt="" width={38} height={38} />
          <p className="qc-dialogue__line" data-testid="forge-greeting">
            {view.phase === "idle" ? greeting : view.phase === "done" ? "It is done. Your campaign is sealed." : view.phase === "failed" ? "The forge falters…" : "Stand by the fire while the Guild works."}
          </p>
        </div>

        {view.phase === "idle" && (
          <form className="qc-forge__form" onSubmit={onSubmit}>
            <label className="qc-forge__label" htmlFor="qc-ambition">
              Your ambition
            </label>
            <textarea
              id="qc-ambition"
              ref={fieldRef}
              className="qc-forge__field"
              data-testid="forge-input"
              value={ambition}
              maxLength={MAX}
              rows={3}
              placeholder="I want to learn bass guitar"
              onChange={(event) => setAmbition(event.target.value)}
            />
            <div className="qc-forge__row">
              <span className="qc-dim">
                {trimmed.length}/{MAX}
              </span>
              <button type="submit" className="qc-btn qc-btn--primary" data-testid="forge-submit" disabled={!valid}>
                COMMISSION
              </button>
            </div>
          </form>
        )}

        {view.phase !== "idle" && (
          <div className="qc-forge__scene">
            <div className="qc-forge__parchment" aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element -- pixel sprite */}
              <img className="qc-forge__sheet" src="/game/forge/parchment.png" alt="" width={16} height={16} />
              {view.phase === "forging" && (
                // eslint-disable-next-line @next/next/no-img-element -- pixel sprite
                <img className="qc-forge__quill" src="/game/forge/quill.png" alt="" width={16} height={16} />
              )}
              {view.phase === "done" && (
                // eslint-disable-next-line @next/next/no-img-element -- pixel sprite
                <img className="qc-forge__seal" src="/game/forge/seal.png" alt="" width={9} height={9} />
              )}
            </div>

            <ol className="qc-forge__stages" aria-live="polite" data-testid="forge-stages">
              {view.stages.map((entry, index) => (
                <li key={`${entry.stage}-${index}`} className="qc-forge__stage" data-testid="forge-stage" data-stage={entry.stage}>
                  {entry.message}
                </li>
              ))}
            </ol>

            {view.drafts.length > 0 && view.phase !== "done" && (
              <div className="qc-forge__drafts">
                <span className="qc-forge__label">Unsealed draft</span>
                <ul>
                  {view.drafts.map((draft) => (
                    <li key={draft} className="qc-forge__draft" data-testid="forge-draft">
                      {draft}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {view.diagnostics.map((message) => (
              <p key={message} className="qc-forge__diagnostic" data-testid="forge-diagnostic">
                {message}
              </p>
            ))}
          </div>
        )}

        {view.phase === "done" && view.done && (
          <div className="qc-forge__reveal" data-testid="forge-reveal">
            <p className="qc-forge__title" data-testid="forge-title">
              {view.done.title}
            </p>
            {view.done.fellBack && (
              <p className="qc-dim" data-testid="forge-fallback">
                Drafted by the Guild archivist from the old records.
              </p>
            )}
            <button ref={returnRef} type="button" className="qc-btn qc-btn--primary" data-testid="forge-return" onClick={onReturn}>
              RETURN TO GUILD TOWN
            </button>
          </div>
        )}

        {view.phase === "failed" && (
          <div className="qc-forge__reveal">
            <p className="qc-overlay__error" role="alert" data-testid="forge-error">
              {view.error}
            </p>
            <button type="button" className="qc-btn" data-testid="forge-retry" onClick={reset}>
              SPEAK AGAIN
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
