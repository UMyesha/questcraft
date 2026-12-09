"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { FORGE_STAGES, forgeErrorMessage, type ForgeWireStage } from "@/lib/forgeProtocol";
import { IDLE_FORGE, forgeReducer, readForgeStream, type ForgeView } from "@/lib/forgeClient";

/**
 * Drives one forge from the Guild Master's dialogue.
 *
 * Only `done` (sent after the commit) or a READY status means a campaign
 * exists. If the stream drops — the tab slept, the network blinked — the hook
 * does not submit again: it asks the status endpoint what the generation it
 * already started became. Re-opening the Guild Master mid-forge resumes the
 * same way, from `/latest`.
 */

interface StatusView {
  readonly id: string;
  readonly status: "PENDING" | "READY" | "FAILED";
  readonly stage: string;
  readonly source: "LLM" | "TEMPLATE" | "FIXTURE" | null;
  readonly campaignId: string | null;
  readonly campaignTitle: string | null;
  readonly error: string | null;
  readonly fellBack: boolean;
  readonly message: string | null;
}

const POLL_MS = 1000;
const POLL_LIMIT = 120;

function asStage(stage: string): ForgeWireStage {
  return (FORGE_STAGES as readonly string[]).includes(stage) ? (stage as ForgeWireStage) : "QUEUED";
}

function newRequestId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface ForgeControls {
  readonly view: ForgeView;
  readonly submit: (goal: string) => void;
  readonly reset: () => void;
}

export function useForge(): ForgeControls {
  const [view, dispatch] = useReducer(forgeReducer, IDLE_FORGE);
  const inFlight = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const applyStatus = useCallback((status: StatusView): boolean => {
    if (status.status === "READY" && status.campaignId && status.source) {
      if (status.message) dispatch({ type: "event", event: { type: "diagnostic", message: status.message } });
      dispatch({
        type: "event",
        event: { type: "done", generationId: status.id, campaignId: status.campaignId, title: status.campaignTitle ?? "", source: status.source, fellBack: status.fellBack },
      });
      return true;
    }
    if (status.status === "FAILED") {
      const code = status.error ?? "E_UNKNOWN";
      dispatch({ type: "event", event: { type: "failed", generationId: status.id, code, message: forgeErrorMessage(code) } });
      return true;
    }
    return false;
  }, []);

  /** Recovery: poll a generation we already started until it is terminal. */
  const follow = useCallback(
    async (generationId: string) => {
      for (let tries = 0; tries < POLL_LIMIT && alive.current; tries++) {
        try {
          const response = await fetch(`/api/campaigns/generation/${encodeURIComponent(generationId)}`, { cache: "no-store" });
          if (response.ok && applyStatus((await response.json()) as StatusView)) return;
          if (response.status === 404 || response.status === 401) break;
        } catch {
          /* offline for a moment; keep waiting */
        }
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      }
      if (alive.current) dispatch({ type: "refused", message: forgeErrorMessage("E_UNKNOWN") });
    },
    [applyStatus],
  );

  // On opening: if a generation is still running (a reload, a closed dialogue),
  // pick it up instead of offering a fresh form.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/campaigns/generation/latest", { cache: "no-store" });
        if (!response.ok || cancelled) return;
        const body = (await response.json()) as { generation: StatusView | null };
        if (body.generation?.status === "PENDING" && !inFlight.current) {
          inFlight.current = true;
          dispatch({ type: "resume", generationId: body.generation.id, stage: asStage(body.generation.stage) });
          await follow(body.generation.id);
          inFlight.current = false;
        }
      } catch {
        /* nothing to resume */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [follow]);

  const submit = useCallback(
    (goal: string) => {
      // Synchronous guard: a double click is one request.
      if (inFlight.current) return;
      inFlight.current = true;
      const requestId = newRequestId();
      dispatch({ type: "submit" });

      void (async () => {
        try {
          // One requestId per submission: if this request is retried by the
          // browser or the network, the server recognises it and charges once.
          const response = await fetch("/api/campaigns/generate", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ goal, requestId }),
          });
          if (!response.ok || !response.body) {
            const refusal = (await response.json().catch(() => null)) as { code?: string; generationId?: string } | null;
            if (refusal?.code === "E_GENERATION_IN_PROGRESS" && refusal.generationId) {
              dispatch({ type: "resume", generationId: refusal.generationId, stage: "QUEUED" });
              await follow(refusal.generationId);
              return;
            }
            dispatch({ type: "refused", message: forgeErrorMessage(refusal?.code ?? "E_UNKNOWN") });
            return;
          }
          const outcome = await readForgeStream(response.body, (event) => {
            if (alive.current) dispatch({ type: "event", event });
          });
          // No terminal event: the stream dropped, or this was a replay of a
          // generation still running. Either way, ask what it became.
          if (!outcome.terminal) {
            if (outcome.generationId) await follow(outcome.generationId);
            else dispatch({ type: "refused", message: forgeErrorMessage("E_UNKNOWN") });
          }
        } catch {
          dispatch({ type: "refused", message: forgeErrorMessage("E_UNKNOWN") });
        } finally {
          inFlight.current = false;
        }
      })();
    },
    [follow],
  );

  const reset = useCallback(() => {
    if (!inFlight.current) dispatch({ type: "reset" });
  }, []);

  return { view, submit, reset };
}
