import { expect, test, type Page } from "@playwright/test";
import { hashPassword } from "../../src/server/password";
import { E2E_PASSWORD, db, hold, signUpAndAwaken, uniqueEmail, waitForHub } from "./helpers";

/**
 * Security hardening against a real `next start` (docs/SECURITY.md):
 *
 *  - /_next/image is disabled; game assets are served untouched from /public.
 *  - Server Action bodies are capped at 64 KB (Next's default is 1 MB).
 *  - POST /api/campaigns/generate enforces 4,096 UTF-8 bytes before anything
 *    else runs, whether or not the request declares a Content-Length.
 *  - The public Auth.js POST endpoints are capped at 8 KB, and still work.
 *
 * Requests go over real HTTP so the framework's own parsing is in the loop.
 */

const GENERATE = "/api/campaigns/generate";
const encoder = new TextEncoder();

function origin(page: Page): string {
  return new URL(page.url()).origin;
}

async function positionOf(email: string): Promise<{ hubTileX: number; hubTileY: number }> {
  return db.character.findFirstOrThrow({ where: { user: { email } }, select: { hubTileX: true, hubTileY: true } });
}

async function cookieHeader(page: Page): Promise<string> {
  return (await page.context().cookies()).map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
}

/** Sends a body with NO Content-Length (chunked transfer), as Node's fetch does for a stream. */
async function postChunked(url: string, bytes: Uint8Array, headers: Record<string, string>): Promise<Response> {
  let offset = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.byteLength) return controller.close();
      controller.enqueue(bytes.slice(offset, offset + 1024));
      offset += 1024;
    },
  });
  return fetch(url, { method: "POST", body, headers, duplex: "half" } as RequestInit);
}

test.describe("security hardening", () => {
  test("image optimisation is disabled while game assets load untouched", async ({ page, request }) => {
    const asset = "/game/forge/parchment.png";
    const direct = await request.get(asset);
    expect(direct.status()).toBe(200);
    expect(direct.headers()["content-type"]).toBe("image/png");

    // An otherwise valid optimisation request for that same asset.
    const optimised = await request.get(`/_next/image?url=${encodeURIComponent(asset)}&w=64&q=75`);
    expect(optimised.status()).toBe(404);
    expect(optimised.headers()["content-type"] ?? "").not.toMatch(/^image\//);

    // The real game loads every asset straight from /public, none via the optimiser.
    const assets: { url: string; status: number }[] = [];
    page.on("response", (response) => {
      const path = new URL(response.url()).pathname;
      if (path.startsWith("/game/") || path.startsWith("/_next/image")) assets.push({ url: path, status: response.status() });
    });
    await signUpAndAwaken(page);
    await expect(page.locator("canvas")).toHaveCount(1);
    await expect.poll(() => assets.length, { timeout: 30_000 }).toBeGreaterThan(5);
    await page.waitForLoadState("networkidle");
    expect(assets.filter((entry) => entry.url.startsWith("/_next/image"))).toEqual([]);
    expect(assets.filter((entry) => entry.status >= 400)).toEqual([]);
  });

  test("Server Actions refuse a body over 64 KB and still run one under it", async ({ page }) => {
    // Sign-up and character creation are themselves Server Actions under the new cap.
    const email = await signUpAndAwaken(page);
    await waitForHub(page);

    // Walking makes the bridge save the position through its Server Action:
    // capture that real request, then replay its action id with padded bodies.
    const saved = page.waitForRequest((request) => Boolean(request.headers()["next-action"]) && (request.postData() ?? "").includes("tileX"), {
      timeout: 20_000,
    });
    await hold(page, "KeyD", 900);
    const actionId = (await saved).headers()["next-action"] as string;
    await expect.poll(async () => (await positionOf(email)).hubTileX, { timeout: 10_000 }).not.toBe(20);

    const post = (body: string, contentType = "text/plain;charset=UTF-8") =>
      page.request.post("/play", { headers: { "next-action": actionId, "content-type": contentType, accept: "text/x-component" }, data: body });
    // The schema strips unknown keys, so `pad` only adds size; the position is the observable effect.
    const move = (tileX: number, tileY: number, padBytes: number) => JSON.stringify([{ tileX, tileY, pad: "x".repeat(padBytes) }]);

    // Under the cap: the action runs and the position is written.
    const under = await post(move(3, 4, 60 * 1024));
    expect(under.status()).toBe(200);
    expect(await positionOf(email)).toEqual({ hubTileX: 3, hubTileY: 4 });

    // Over the cap: refused before the action runs. Next 15 reports its own
    // "Body exceeded 64kb limit" ApiError(413) as an error response, so the
    // database is the proof that nothing was processed.
    const over = await post(move(5, 6, 70 * 1024));
    expect(over.ok()).toBe(false);
    expect(await positionOf(email)).toEqual({ hubTileX: 3, hubTileY: 4 });

    const boundary = "----questcraft-security";
    const multipart = [`--${boundary}`, 'Content-Disposition: form-data; name="1"', "", move(7, 8, 70 * 1024), `--${boundary}--`, ""].join("\r\n");
    const overMultipart = await post(multipart, `multipart/form-data; boundary=${boundary}`);
    expect(overMultipart.ok()).toBe(false);
    expect(await positionOf(email)).toEqual({ hubTileX: 3, hubTileY: 4 });
  });

  test("the forge refuses oversized bodies, declared or streamed, before any work", async ({ page, request }) => {
    // Declared and unauthenticated: refused before the session is even read.
    const declared = await request.post(GENERATE, { headers: { "content-type": "application/json" }, data: " ".repeat(5000) });
    expect(declared.status()).toBe(413);

    const email = await signUpAndAwaken(page);
    const userId = (await db.user.findUniqueOrThrow({ where: { email }, select: { id: true } })).id;
    const headers = { "content-type": "application/json", cookie: await cookieHeader(page) };
    const url = `${origin(page)}${GENERATE}`;

    // No Content-Length at all: 64 KB, streamed.
    const streamed = await postChunked(url, encoder.encode(`{"goal":"${"a".repeat(64 * 1024)}"}`), headers);
    expect(streamed.status).toBe(413);

    // Under 4,096 characters but over 4,096 UTF-8 bytes.
    const multibyte = JSON.stringify({ goal: `I want to learn ${"€".repeat(1500)}`, requestId: `sec-${Date.now()}` });
    expect(multibyte.length).toBeLessThan(4096);
    expect((await postChunked(url, encoder.encode(multibyte), headers)).status).toBe(413);
    expect((await page.request.post(GENERATE, { headers: { "content-type": "application/json" }, data: multibyte })).status()).toBe(413);

    // Nothing was reserved, charged or started for this account.
    expect(await db.campaignGeneration.count({ where: { userId } })).toBe(0);
  });

  test("Auth.js POST endpoints refuse oversized bodies and still sign a member in", async ({ request }) => {
    // An account to sign in with, hashed exactly as sign-up hashes it.
    const email = uniqueEmail();
    await db.user.create({ data: { email, passwordHash: await hashPassword(E2E_PASSWORD) } });

    const csrf = (await (await request.get("/api/auth/csrf")).json()) as { csrfToken: string };
    const form = (fields: Record<string, string>) => new URLSearchParams(fields).toString();
    const callback = "/api/auth/callback/credentials";
    const formHeaders = { "content-type": "application/x-www-form-urlencoded" };

    const oversized = await request.post(callback, {
      headers: formHeaders,
      data: form({ csrfToken: csrf.csrfToken, email, password: "p".repeat(20 * 1024) }),
      maxRedirects: 0,
    });
    expect(oversized.status()).toBe(413);

    const ok = await request.post(callback, {
      headers: formHeaders,
      data: form({ csrfToken: csrf.csrfToken, email, password: E2E_PASSWORD, callbackUrl: "/play" }),
      maxRedirects: 0,
    });
    expect(ok.status()).toBe(302);
    const session = (await request.storageState()).cookies.find((cookie) => cookie.name.endsWith("authjs.session-token"));
    expect(session, "Auth.js issued a session through the bounded route").toBeTruthy();
  });
});
