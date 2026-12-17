import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCharacter, createUser, db, expectEveryLedgerConsistent, resetDatabase } from "./helpers";

/**
 * POST /api/campaigns/generate, called as Next calls it, against a real
 * PostgreSQL. The body ceiling (4,096 UTF-8 bytes) is enforced before JSON,
 * the schema, the quota or the provider: a refused request leaves no
 * generation row, no quota charge and no provider call behind.
 *
 * Only the session lookup is replaced (there is no Next request context here);
 * everything after it is the production code path.
 */

const session = vi.hoisted(() => ({ userId: null as string | null, lookups: 0 }));
vi.mock("@/server/authz", () => ({
  getSessionUserId: async () => {
    session.lookups += 1;
    return session.userId;
  },
}));

const runner = vi.hoisted(() => ({ calls: 0 }));
vi.mock("@/server/forgeRunner", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/server/forgeRunner")>();
  return {
    ...original,
    runGeneration: (...args: Parameters<typeof original.runGeneration>) => {
      runner.calls += 1;
      return original.runGeneration(...args);
    },
  };
});

const { POST } = await import("@/app/api/campaigns/generate/route");
const { remainingQuota } = await import("@/server/services/generationService");

const LIMIT = 4096;
const URL_ = "http://questcraft.test/api/campaigns/generate";
const encoder = new TextEncoder();
let sequence = 0;
const requestId = () => `route-${Date.now()}-${++sequence}`;

/** A JSON body padded with insignificant whitespace to exactly `bytes` UTF-8 bytes. */
function bodyOfSize(bytes: number, goal = "I want to learn bass guitar"): string {
  const json = JSON.stringify({ goal, requestId: requestId() });
  const size = encoder.encode(json).byteLength;
  if (size > bytes) throw new Error(`body already ${size} bytes`);
  return json + " ".repeat(bytes - size);
}

/** With Content-Length, as Node's HTTP server presents an ordinary request. */
function declared(body: string): Request {
  return new Request(URL_, {
    method: "POST",
    body,
    headers: { "content-type": "application/json", "content-length": String(encoder.encode(body).byteLength) },
  });
}

/** No Content-Length: the body arrives as a stream, as with chunked transfer. */
function streamed(body: string | Uint8Array, chunk = 512): Request {
  const bytes = typeof body === "string" ? encoder.encode(body) : body;
  let offset = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.byteLength) return controller.close();
      controller.enqueue(bytes.slice(offset, offset + chunk));
      offset += chunk;
    },
  });
  return new Request(URL_, { method: "POST", body: stream, headers: { "content-type": "application/json" }, duplex: "half" } as RequestInit);
}

async function nothingHappened(quotaBefore: number) {
  expect(await db.campaignGeneration.count()).toBe(0);
  expect(await db.campaign.count()).toBe(0);
  expect(await remainingQuota(session.userId as string)).toBe(quotaBefore);
  expect(runner.calls).toBe(0);
}

beforeEach(async () => {
  await resetDatabase();
  session.userId = (await createUser()).id;
  session.lookups = 0;
  runner.calls = 0;
  await createCharacter(session.userId);
  process.env.FORGE_PACE_MS = "0";
});

afterEach(async () => {
  await expectEveryLedgerConsistent();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("the generate route's body ceiling", () => {
  it("refuses a declared oversize body with 413 before the session lookup", async () => {
    const quota = await remainingQuota(session.userId as string);
    const response = await POST(declared(bodyOfSize(LIMIT + 1)));
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ code: "E_INVALID_AMBITION" });
    expect(session.lookups).toBe(0);
    await nothingHappened(quota);
  });

  it("refuses an oversize body that has no Content-Length with 413", async () => {
    const quota = await remainingQuota(session.userId as string);
    const response = await POST(streamed(bodyOfSize(64 * 1024 - 1).padEnd(64 * 1024, " ")));
    expect(response.status).toBe(413);
    await nothingHappened(quota);
  });

  it("counts UTF-8 bytes: a body under 4,096 characters but over 4,096 bytes is refused", async () => {
    const quota = await remainingQuota(session.userId as string);
    // 1,500 euro signs in the goal: ~1,550 characters, ~4,550 bytes.
    const body = JSON.stringify({ goal: `I want to learn ${"€".repeat(1500)}`, requestId: requestId() });
    expect(body.length).toBeLessThan(LIMIT);
    expect(encoder.encode(body).byteLength).toBeGreaterThan(LIMIT);
    for (const request of [declared(body), streamed(body)]) expect((await POST(request)).status).toBe(413);
    await nothingHappened(quota);
  });

  it("refuses malformed bodies with 400 and no side effects", async () => {
    const quota = await remainingQuota(session.userId as string);
    for (const request of [
      declared("{ not json"),
      declared(JSON.stringify({ goal: "too short", requestId: "x" })),
      declared(JSON.stringify({ goal: "I want to learn bass guitar", requestId: requestId(), extra: 1 })),
      streamed(new Uint8Array([0x7b, 0x22, 0xff, 0xfe, 0x22, 0x7d])),
      streamed(""),
    ])
      expect((await POST(request)).status).toBe(400);
    await nothingHappened(quota);
  });

  it("still refuses an unauthenticated caller with 401 when the body is small", async () => {
    session.userId = null;
    expect((await POST(declared(bodyOfSize(200)))).status).toBe(401);
    expect(await db.campaignGeneration.count()).toBe(0);
  });

  it("accepts a body of exactly 4,096 bytes, with or without Content-Length, multibyte included", async () => {
    // Multibyte goal (bytes > characters), padded to exactly the ceiling.
    const goal = "I want to learn the Spanish guitar — señor style";
    for (const make of [declared, streamed]) {
      await resetDatabase();
      session.userId = (await createUser()).id;
      await createCharacter(session.userId);
      runner.calls = 0;

      const body = bodyOfSize(LIMIT, goal);
      expect(encoder.encode(body).byteLength).toBe(LIMIT);
      const quota = await remainingQuota(session.userId);
      const response = await POST(make(body));
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("text/event-stream");
      const stream = await response.text();
      expect(stream).toContain('"type":"done"');

      expect(runner.calls).toBe(1);
      const [generation] = await db.campaignGeneration.findMany({ where: { userId: session.userId } });
      expect(generation).toMatchObject({ status: "READY", source: "TEMPLATE" });
      expect(await remainingQuota(session.userId)).toBe(quota - 1);
    }
  });

  it("refuses 4,097 bytes in both framings", async () => {
    const quota = await remainingQuota(session.userId as string);
    expect((await POST(declared(bodyOfSize(LIMIT + 1)))).status).toBe(413);
    expect((await POST(streamed(bodyOfSize(LIMIT + 1)))).status).toBe(413);
    await nothingHappened(quota);
  });
});
