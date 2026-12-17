/**
 * Reading an untrusted request body under a hard byte ceiling.
 *
 * `await request.text()` buffers the WHOLE body before anyone can look at its
 * size, and `string.length` counts UTF-16 code units, not the bytes that
 * arrived. Both let a client make the server hold far more than the limit it
 * thinks it enforces. This module enforces the ceiling on the bytes themselves:
 *
 *  1. A declared `Content-Length` above the ceiling is refused before a single
 *     body byte is read.
 *  2. Otherwise the stream is read chunk by chunk and the running byte count is
 *     checked after every chunk. Past the ceiling, reading stops and the stream
 *     is cancelled, so the rest of the upload is never buffered. This is what
 *     covers a body with no `Content-Length` (chunked transfer) or a lying one.
 *  3. The bytes are decoded as strict UTF-8; invalid UTF-8 is malformed, never
 *     silently replaced with U+FFFD.
 *
 * Nothing here parses JSON or runs a schema: the point is that those run only
 * on input already known to be small.
 */

export type BodyRefusal = "TOO_LARGE" | "MALFORMED";

export type BoundedBytes =
  | { readonly ok: true; readonly bytes: Uint8Array<ArrayBuffer> }
  | { readonly ok: false; readonly reason: BodyRefusal };

export type BoundedText =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: BodyRefusal };

/** HTTP status for a refusal: 413 for size, 400 for anything malformed. */
export function refusalStatus(reason: BodyRefusal): 413 | 400 {
  return reason === "TOO_LARGE" ? 413 : 400;
}

/**
 * Checks only the declared length. `null` means "no verdict yet": the header is
 * absent or within the ceiling, and the real byte count must still be enforced
 * while reading.
 */
export function declaredLengthRefusal(headers: Headers, maxBytes: number): BodyRefusal | null {
  const declared = headers.get("content-length");
  if (declared === null) return null;
  const trimmed = declared.trim();
  if (!/^\d{1,15}$/.test(trimmed)) return "MALFORMED";
  return Number(trimmed) > maxBytes ? "TOO_LARGE" : null;
}

function discard(stream: ReadableStream<Uint8Array> | null): void {
  if (!stream || stream.locked) return;
  stream.cancel().catch(() => undefined);
}

export async function readBoundedBytes(request: Request, maxBytes: number): Promise<BoundedBytes> {
  const declared = declaredLengthRefusal(request.headers, maxBytes);
  if (declared) {
    discard(request.body);
    return { ok: false, reason: declared };
  }
  if (!request.body) return { ok: true, bytes: new Uint8Array(0) };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        // Stop here: the remainder of the upload is never read into memory.
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: "TOO_LARGE" };
      }
      chunks.push(value);
    }
  } catch {
    // The client aborted or the stream errored: there is no body to trust.
    return { ok: false, reason: "MALFORMED" };
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes };
}

export async function readBoundedText(request: Request, maxBytes: number): Promise<BoundedText> {
  const body = await readBoundedBytes(request, maxBytes);
  if (!body.ok) return body;
  try {
    return { ok: true, text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(body.bytes) };
  } catch {
    return { ok: false, reason: "MALFORMED" };
  }
}
