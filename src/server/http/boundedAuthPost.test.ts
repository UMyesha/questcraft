import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { AUTH_MAX_BODY_BYTES, boundedAuthPost } from "./boundedAuthPost";

const URL_ = "http://questcraft.test/api/auth/callback/credentials";

function form(size: number): string {
  const filler = "a".repeat(Math.max(0, size - "email=x%40y.z&password=".length));
  return `email=x%40y.z&password=${filler}`;
}

describe("boundedAuthPost", () => {
  it("refuses an oversized Auth.js POST with 413 and never calls Auth.js", async () => {
    const handler = vi.fn(async () => new Response("handled"));
    const response = await boundedAuthPost(handler)(
      new NextRequest(URL_, { method: "POST", body: form(AUTH_MAX_BODY_BYTES + 1), headers: { "content-type": "application/x-www-form-urlencoded" } }),
    );
    expect(response.status).toBe(413);
    expect(handler).not.toHaveBeenCalled();
  });

  it("refuses a streamed oversized body that carries no Content-Length", async () => {
    const handler = vi.fn(async () => new Response("handled"));
    const big = new TextEncoder().encode(form(AUTH_MAX_BODY_BYTES * 4));
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let offset = 0; offset < big.byteLength; offset += 1024) controller.enqueue(big.slice(offset, offset + 1024));
        controller.close();
      },
    });
    const response = await boundedAuthPost(handler)(new NextRequest(URL_, { method: "POST", body, duplex: "half" } as never));
    expect(response.status).toBe(413);
    expect(handler).not.toHaveBeenCalled();
  });

  it("hands a legitimate form to Auth.js unchanged: method, URL, cookies and bytes", async () => {
    const seen: { method: string; url: string; cookie: string | null; length: string | null; text: string }[] = [];
    const handler = vi.fn(async (request: NextRequest) => {
      seen.push({
        method: request.method,
        url: request.url,
        cookie: request.headers.get("cookie"),
        length: request.headers.get("content-length"),
        text: await request.text(),
      });
      return new Response("handled");
    });
    const body = "csrfToken=abc&email=demo%40questcraft.dev&password=p%C3%A4ss";
    const response = await boundedAuthPost(handler)(
      new NextRequest(URL_, {
        method: "POST",
        body,
        headers: { "content-type": "application/x-www-form-urlencoded", cookie: "authjs.csrf-token=abc" },
      }),
    );
    expect(await response.text()).toBe("handled");
    expect(seen).toEqual([
      { method: "POST", url: URL_, cookie: "authjs.csrf-token=abc", length: String(new TextEncoder().encode(body).byteLength), text: body },
    ]);
  });

  it("parses as a form on the far side, as Auth.js will read it", async () => {
    let email: FormDataEntryValue | null = null;
    await boundedAuthPost(async (request) => {
      email = (await request.formData()).get("email");
      return new Response(null, { status: 204 });
    })(new NextRequest(URL_, { method: "POST", body: "email=demo%40questcraft.dev", headers: { "content-type": "application/x-www-form-urlencoded" } }));
    expect(email).toBe("demo@questcraft.dev");
  });
});
