import { describe, expect, it } from "vitest";
import { declaredLengthRefusal, readBoundedBytes, readBoundedText, refusalStatus } from "./boundedBody";

const LIMIT = 4096;
const encoder = new TextEncoder();

/** A request whose body is a stream: no Content-Length, exactly like a chunked upload. */
function streamedRequest(chunks: Uint8Array[], headers: Record<string, string> = {}) {
  let pulled = 0;
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = chunks[pulled];
      if (next === undefined) {
        controller.close();
        return;
      }
      pulled += 1;
      controller.enqueue(next);
    },
    cancel() {
      cancelled = true;
    },
  });
  const request = new Request("http://questcraft.test/api", { method: "POST", body, headers, duplex: "half" } as RequestInit);
  return { request, pulled: () => pulled, cancelled: () => cancelled };
}

const chunksOf = (size: number, count: number) => Array.from({ length: count }, () => new Uint8Array(size).fill(0x20));

describe("declaredLengthRefusal", () => {
  it("has no verdict without a Content-Length, or within the ceiling", () => {
    expect(declaredLengthRefusal(new Headers(), LIMIT)).toBeNull();
    expect(declaredLengthRefusal(new Headers({ "content-length": "4096" }), LIMIT)).toBeNull();
    expect(declaredLengthRefusal(new Headers({ "content-length": "0" }), LIMIT)).toBeNull();
  });

  it("refuses a declared length one byte over the ceiling", () => {
    expect(declaredLengthRefusal(new Headers({ "content-length": "4097" }), LIMIT)).toBe("TOO_LARGE");
    expect(declaredLengthRefusal(new Headers({ "content-length": "999999999999" }), LIMIT)).toBe("TOO_LARGE");
  });

  it("treats a malformed Content-Length as malformed, not as absent", () => {
    for (const value of ["-1", "12abc", "1e9", "", "9999999999999999999"])
      expect(declaredLengthRefusal(new Headers({ "content-length": value }), LIMIT), value).toBe("MALFORMED");
  });
});

describe("readBoundedBytes", () => {
  it("refuses a declared oversize body without reading any of it", async () => {
    const upload = streamedRequest(chunksOf(1024, 64), { "content-length": String(64 * 1024) });
    expect(await readBoundedBytes(upload.request, LIMIT)).toEqual({ ok: false, reason: "TOO_LARGE" });
    expect(upload.pulled()).toBe(0);
  });

  it("stops reading and cancels a body without Content-Length once it passes the ceiling", async () => {
    // 1 MiB offered in 1 KiB chunks; only the first five may ever be pulled.
    const upload = streamedRequest(chunksOf(1024, 1024));
    expect(await readBoundedBytes(upload.request, LIMIT)).toEqual({ ok: false, reason: "TOO_LARGE" });
    expect(upload.pulled()).toBeLessThanOrEqual(Math.ceil(LIMIT / 1024) + 2);
    expect(upload.cancelled()).toBe(true);
  });

  it("enforces the real byte count even when Content-Length understates it", async () => {
    const upload = streamedRequest(chunksOf(1024, 16), { "content-length": "10" });
    expect(await readBoundedBytes(upload.request, LIMIT)).toEqual({ ok: false, reason: "TOO_LARGE" });
  });

  it("accepts a body of exactly the ceiling, and refuses one byte more", async () => {
    const exact = await readBoundedBytes(streamedRequest([new Uint8Array(LIMIT)]).request, LIMIT);
    expect(exact.ok && exact.bytes.byteLength).toBe(LIMIT);
    const over = await readBoundedBytes(streamedRequest([new Uint8Array(LIMIT), new Uint8Array(1)]).request, LIMIT);
    expect(over).toEqual({ ok: false, reason: "TOO_LARGE" });
  });

  it("reassembles a body that arrives in many chunks", async () => {
    const result = await readBoundedBytes(streamedRequest(chunksOf(100, 40)).request, LIMIT);
    expect(result.ok && result.bytes.byteLength).toBe(4000);
  });

  it("reads an absent body as empty", async () => {
    const result = await readBoundedBytes(new Request("http://questcraft.test/api", { method: "POST" }), LIMIT);
    expect(result.ok && result.bytes.byteLength).toBe(0);
  });

  it("treats a stream that errors as malformed", async () => {
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error("connection reset"));
      },
    });
    const request = new Request("http://questcraft.test/api", { method: "POST", body, duplex: "half" } as RequestInit);
    expect(await readBoundedBytes(request, LIMIT)).toEqual({ ok: false, reason: "MALFORMED" });
  });
});

describe("readBoundedText", () => {
  it("counts UTF-8 bytes, not string length", async () => {
    // 1,400 euro signs: 1,400 UTF-16 units but 4,200 bytes.
    const text = "€".repeat(1400);
    expect(text.length).toBeLessThan(LIMIT);
    expect(encoder.encode(text).byteLength).toBeGreaterThan(LIMIT);
    expect(await readBoundedText(streamedRequest([encoder.encode(text)]).request, LIMIT)).toEqual({ ok: false, reason: "TOO_LARGE" });
  });

  it("accepts multibyte text that is exactly at the ceiling and decodes it intact", async () => {
    // 1,365 x 3 bytes + 1 byte = 4,096 bytes; chunked mid-character on purpose.
    const text = `${"€".repeat(1365)}!`;
    const bytes = encoder.encode(text);
    expect(bytes.byteLength).toBe(LIMIT);
    const result = await readBoundedText(streamedRequest([bytes.slice(0, 1000), bytes.slice(1000)]).request, LIMIT);
    expect(result).toEqual({ ok: true, text });
  });

  it("refuses invalid UTF-8 rather than replacing it", async () => {
    const result = await readBoundedText(streamedRequest([new Uint8Array([0x7b, 0xff, 0xfe, 0x7d])]).request, LIMIT);
    expect(result).toEqual({ ok: false, reason: "MALFORMED" });
  });
});

describe("refusalStatus", () => {
  it("maps size to 413 and everything else to 400", () => {
    expect(refusalStatus("TOO_LARGE")).toBe(413);
    expect(refusalStatus("MALFORMED")).toBe(400);
  });
});
