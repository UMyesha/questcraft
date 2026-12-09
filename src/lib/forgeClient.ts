/**
 * The client half of the forge protocol: a pure reducer for what the Guild
 * Master shows, and a stream reader that turns bytes into validated events.
 * Neither touches React or the DOM, so both are unit-tested directly.
 */
import { forgeErrorMessage, forgeEventSchema, isTerminal, type ForgeWireEvent, type ForgeWireStage } from "./forgeProtocol";
import { SseParser } from "./sse";

export interface ForgeView {
  readonly phase: "idle" | "forging" | "done" | "failed";
  readonly generationId: string | null;
  readonly stages: ReadonlyArray<{ readonly stage: ForgeWireStage; readonly message: string }>;
  /** Unvalidated draft fragments, for the parchment only. */
  readonly drafts: readonly string[];
  readonly diagnostics: readonly string[];
  readonly done: Extract<ForgeWireEvent, { type: "done" }> | null;
  readonly error: string | null;
}

export const IDLE_FORGE: ForgeView = Object.freeze({
  phase: "idle",
  generationId: null,
  stages: [],
  drafts: [],
  diagnostics: [],
  done: null,
  error: null,
});

export type ForgeAction =
  | { readonly type: "submit" }
  | { readonly type: "event"; readonly event: ForgeWireEvent }
  | { readonly type: "refused"; readonly message: string }
  | { readonly type: "resume"; readonly generationId: string; readonly stage: ForgeWireStage }
  | { readonly type: "reset" };

/**
 * Pure. Once a terminal event has been applied, every later event is ignored —
 * a duplicated `done`, a stray `stage` after `failed`, or a replayed stream all
 * leave the view exactly as the first terminal event set it.
 */
export function forgeReducer(state: ForgeView, action: ForgeAction): ForgeView {
  switch (action.type) {
    case "submit":
      return { ...IDLE_FORGE, phase: "forging" };
    case "reset":
      return IDLE_FORGE;
    case "refused":
      return { ...state, phase: "failed", error: action.message };
    case "resume":
      return { ...IDLE_FORGE, phase: "forging", generationId: action.generationId, stages: [{ stage: action.stage, message: "The Guild is still at work on your campaign…" }] };
    case "event": {
      if (state.phase === "done" || state.phase === "failed") return state;
      const event = action.event;
      switch (event.type) {
        case "accepted":
        case "pending":
          return { ...state, phase: "forging", generationId: event.generationId };
        case "stage":
          return { ...state, stages: [...state.stages, { stage: event.stage, message: event.message }].slice(-12) };
        case "draft":
          return state.drafts.includes(event.text) ? state : { ...state, drafts: [...state.drafts, event.text].slice(0, 5) };
        case "diagnostic":
          return { ...state, diagnostics: [...state.diagnostics, event.message].slice(0, 4) };
        case "done":
          return { ...state, phase: "done", generationId: event.generationId, done: event };
        case "failed":
          return { ...state, phase: "failed", generationId: event.generationId ?? state.generationId, error: forgeErrorMessage(event.code) };
      }
    }
  }
}

/** Parses one SSE data payload. Malformed or unknown payloads are dropped, not thrown. */
export function parseForgeData(data: string): ForgeWireEvent | null {
  let json: unknown;
  try {
    json = JSON.parse(data);
  } catch {
    return null;
  }
  const parsed = forgeEventSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

export interface StreamOutcome {
  /** The first terminal event, or null if the stream ended without one (disconnect). */
  readonly terminal: ForgeWireEvent | null;
  readonly generationId: string | null;
  readonly malformed: number;
}

/**
 * Reads an SSE body to its end (or the first terminal event), delivering each
 * validated `forge` event. A stream that ends early returns `terminal: null`
 * with whatever generation id it learned, so the caller can recover by status.
 */
export async function readForgeStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: ForgeWireEvent) => void,
): Promise<StreamOutcome> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parser = new SseParser();
  let generationId: string | null = null;
  let malformed = 0;
  try {
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch {
        // The connection dropped mid-stream.
        return { terminal: null, generationId, malformed };
      }
      const text = chunk.done ? decoder.decode() : decoder.decode(chunk.value, { stream: true });
      for (const message of parser.push(chunk.done ? `${text}\n\n` : text)) {
        if (message.event !== "forge") continue;
        const event = parseForgeData(message.data);
        if (!event) {
          malformed++;
          continue;
        }
        if ("generationId" in event && event.generationId) generationId = event.generationId;
        onEvent(event);
        if (isTerminal(event)) return { terminal: event, generationId, malformed };
      }
      if (chunk.done) return { terminal: null, generationId, malformed };
    }
  } finally {
    reader.cancel().catch(() => undefined);
  }
}
