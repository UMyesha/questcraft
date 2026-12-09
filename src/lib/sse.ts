/**
 * Server-Sent Events: a minimal encoder and an incremental parser.
 *
 * The parser follows the WHATWG event-stream rules that matter here: lines end
 * in LF, CR or CRLF (a CRLF split across two chunks is still one line ending);
 * a blank line dispatches; `data:` lines accumulate with "\n"; one leading space
 * after the colon is dropped; lines starting with ":" are comments (heartbeats);
 * unknown fields are ignored; an event with no data is not dispatched. Chunks
 * may split anywhere, including inside a multi-byte character — the caller
 * feeds decoded text from a streaming TextDecoder.
 */

export interface SseMessage {
  readonly id: string | null;
  readonly event: string;
  readonly data: string;
}

export function encodeSse(event: string, data: unknown, id?: number): string {
  const json = JSON.stringify(data);
  return `${id === undefined ? "" : `id: ${id}\n`}event: ${event}\ndata: ${json}\n\n`;
}

/** A comment frame: keeps proxies from closing an idle stream. */
export const SSE_HEARTBEAT = ": keep-alive\n\n";

export class SseParser {
  private buffer = "";
  private data: string[] = [];
  private event = "";
  private id: string | null = null;
  private pendingCr = false;

  /** Feeds a chunk of decoded text; returns every message it completed. */
  push(chunk: string): SseMessage[] {
    const out: SseMessage[] = [];
    let text = chunk;
    // A CR ended the previous chunk; if this one starts with LF, it was CRLF.
    if (this.pendingCr && text.startsWith("\n")) text = text.slice(1);
    this.pendingCr = false;
    this.buffer += text;

    let start = 0;
    for (let index = 0; index < this.buffer.length; index++) {
      const char = this.buffer[index];
      if (char !== "\n" && char !== "\r") continue;
      const line = this.buffer.slice(start, index);
      if (char === "\r") {
        if (index + 1 < this.buffer.length) {
          if (this.buffer[index + 1] === "\n") index++;
        } else {
          this.pendingCr = true;
        }
      }
      start = index + 1;
      const message = this.line(line);
      if (message) out.push(message);
    }
    this.buffer = this.buffer.slice(start);
    return out;
  }

  private line(line: string): SseMessage | null {
    if (line === "") {
      if (this.data.length === 0) {
        this.event = "";
        return null;
      }
      const message = { id: this.id, event: this.event || "message", data: this.data.join("\n") };
      this.data = [];
      this.event = "";
      return message;
    }
    if (line.startsWith(":")) return null;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "data") this.data.push(value);
    else if (field === "event") this.event = value;
    else if (field === "id" && !value.includes("\0")) this.id = value;
    return null;
  }
}
