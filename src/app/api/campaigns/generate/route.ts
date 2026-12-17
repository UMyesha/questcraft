import { z } from "zod";
import { goalSchema } from "@/ai/schema";
import { forgeErrorMessage, type ForgeWireEvent } from "@/lib/forgeProtocol";
import { SSE_HEARTBEAT, encodeSse } from "@/lib/sse";
import { getSessionUserId } from "@/server/authz";
import { runGeneration } from "@/server/forgeRunner";
import { declaredLengthRefusal, readBoundedText, refusalStatus } from "@/server/http/boundedBody";
import { GenerationError, getGenerationStatus, reserveGeneration } from "@/server/services/generationService";

/**
 * POST /api/campaigns/generate — the forge, streamed.
 *
 * Identity comes from the session; the body carries only the ambition and a
 * client-chosen requestId (one per logical submission, so a retry or a double
 * click is the same generation and the same unit of quota).
 *
 * The response is an SSE stream of `forge` events. The generation itself is
 * NOT tied to the stream: if the player closes the tab, `cancel()` stops the
 * writes and the work carries on to a terminal state that the status endpoint
 * reports. `done` is sent only after the campaign is committed.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** UTF-8 bytes, not string length: see src/server/http/boundedBody.ts. */
const MAX_BODY_BYTES = 4096;
const HEARTBEAT_MS = 15_000;

const bodySchema = z
  .object({
    goal: goalSchema,
    requestId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  })
  .strict();

const STATUS_BY_CODE: Readonly<Record<string, number>> = {
  E_NO_CHARACTER: 409,
  E_CAMPAIGN_ACTIVE: 409,
  E_GENERATION_IN_PROGRESS: 409,
  E_QUOTA_EXCEEDED: 429,
};

function refuse(status: number, code: string, extra: Record<string, unknown> = {}): Response {
  return Response.json({ code, message: forgeErrorMessage(code), ...extra }, { status, headers: { "cache-control": "no-store" } });
}

function sseResponse(run: (emit: (event: ForgeWireEvent) => void) => Promise<void>): Response {
  const encoder = new TextEncoder();
  let open = true;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let sequence = 0;
      const write = (text: string) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          open = false;
        }
      };
      heartbeat = setInterval(() => write(SSE_HEARTBEAT), HEARTBEAT_MS);
      // Deliberately not awaited: the stream starts flowing immediately, and the
      // work outlives the stream if the client goes away.
      void run((event) => write(encodeSse("forge", event, sequence++))).finally(() => {
        clearInterval(heartbeat);
        if (open) {
          open = false;
          try {
            controller.close();
          } catch {
            /* already closed by the client */
          }
        }
      });
    },
    cancel() {
      // The client disconnected. Stop writing; do NOT stop the generation.
      open = false;
      clearInterval(heartbeat);
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store, no-transform",
      "x-accel-buffering": "no",
      connection: "keep-alive",
    },
  });
}

export async function POST(request: Request): Promise<Response> {
  // A declared oversize body is refused before the session lookup and before a
  // single body byte is read.
  const declared = declaredLengthRefusal(request.headers, MAX_BODY_BYTES);
  if (declared) return refuse(refusalStatus(declared), "E_INVALID_AMBITION");

  const userId = await getSessionUserId();
  if (!userId) return refuse(401, "E_UNAUTHORIZED");

  // The real ceiling: UTF-8 bytes, counted while reading, so a body without a
  // Content-Length (or with a false one) is cut off at MAX_BODY_BYTES too.
  // Nothing below — JSON.parse, the schema, the quota, the provider — runs on
  // a body that failed here.
  const body = await readBoundedText(request, MAX_BODY_BYTES);
  if (!body.ok) return refuse(refusalStatus(body.reason), "E_INVALID_AMBITION");
  let json: unknown;
  try {
    json = JSON.parse(body.text);
  } catch {
    return refuse(400, "E_INVALID_AMBITION");
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return refuse(400, "E_INVALID_AMBITION");

  let reservation;
  try {
    reservation = await reserveGeneration(userId, parsed.data.requestId, parsed.data.goal);
  } catch (error) {
    if (error instanceof GenerationError)
      return refuse(STATUS_BY_CODE[error.code] ?? 409, error.code, error.generationId ? { generationId: error.generationId } : {});
    throw error;
  }

  if (reservation.kind === "replay") {
    // The same submission again: report what that generation became. Never
    // start a second one, never charge twice.
    const status = await getGenerationStatus(userId, reservation.generation.id);
    return sseResponse(async (emit) => {
      if (!status) return;
      emit({ type: "accepted", generationId: status.id });
      if (status.status === "READY" && status.campaignId && status.source)
        emit({ type: "done", generationId: status.id, campaignId: status.campaignId, title: status.campaignTitle ?? "", source: status.source, fellBack: status.fellBack });
      else if (status.status === "FAILED")
        emit({ type: "failed", generationId: status.id, code: status.error ?? "E_UNKNOWN", message: forgeErrorMessage(status.error ?? "E_UNKNOWN") });
      else emit({ type: "pending", generationId: status.id });
    });
  }

  const { generation } = reservation;
  return sseResponse((emit) =>
    runGeneration({ id: generation.id, userId, goalText: generation.goalText }, emit, { env: process.env }),
  );
}
