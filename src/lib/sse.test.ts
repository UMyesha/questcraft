import { describe, expect, it } from "vitest";
import { IDLE_FORGE, forgeReducer, parseForgeData, readForgeStream, type ForgeAction } from "./forgeClient";
import { FORGE_ERROR_MESSAGES, forgeErrorMessage, type ForgeWireEvent } from "./forgeProtocol";
import { SSE_HEARTBEAT, SseParser, encodeSse } from "./sse";

const accepted: ForgeWireEvent = { type: "accepted", generationId: "gen1" };
const stage: ForgeWireEvent = { type: "stage", stage: "DRAFTING", message: "The parchment unfurls…" };
const done: ForgeWireEvent = { type: "done", generationId: "gen1", campaignId: "c1", title: "The Bass Guitar Ballad", source: "TEMPLATE", fellBack: false };
const failed: ForgeWireEvent = { type: "failed", generationId: "gen1", code: "E_NO_VALID_CAMPAIGN", message: "x" };

describe("SseParser", () => {
  it("parses a frame written by the encoder", () => {
    expect(new SseParser().push(encodeSse("forge", accepted, 0))).toEqual([{ id: "0", event: "forge", data: JSON.stringify(accepted) }]);
  });

  it("handles a frame split at every possible byte", () => {
    const wire = encodeSse("forge", stage, 3);
    for (let cut = 1; cut < wire.length; cut++) {
      const parser = new SseParser();
      const out = [...parser.push(wire.slice(0, cut)), ...parser.push(wire.slice(cut))];
      expect(out, `cut at ${cut}`).toHaveLength(1);
      expect(JSON.parse(out[0]!.data)).toEqual(stage);
    }
  });

  it("delivers several frames from one chunk, skipping heartbeats", () => {
    const wire = encodeSse("forge", accepted, 0) + SSE_HEARTBEAT + encodeSse("forge", stage, 1) + encodeSse("forge", done, 2);
    expect(new SseParser().push(wire).map((m) => m.id)).toEqual(["0", "1", "2"]);
  });

  it("accepts CRLF and CR line endings, including a CRLF split across chunks", () => {
    const parser = new SseParser();
    const out = [...parser.push("event: forge\r\ndata: 1\r"), ...parser.push("\n\r\n"), ...parser.push("data: 2\r\r")];
    expect(out.map((m) => m.data)).toEqual(["1", "2"]);
  });

  it("joins multi-line data, defaults the event name, and ignores unknown fields", () => {
    const out = new SseParser().push("retry: 10\nfoo\ndata:a\ndata: b\n\n\n");
    expect(out).toEqual([{ id: null, event: "message", data: "a\nb" }]);
  });
});

describe("forgeReducer", () => {
  const run = (actions: ForgeAction[]) => actions.reduce(forgeReducer, IDLE_FORGE);
  const event = (e: ForgeWireEvent): ForgeAction => ({ type: "event", event: e });

  it("walks a normal forge to done", () => {
    const view = run([{ type: "submit" }, event(accepted), event(stage), event({ type: "draft", text: "The Meadow", unvalidated: true }), event({ type: "draft", text: "The Meadow", unvalidated: true }), event({ type: "diagnostic", message: "fixed" }), event(done)]);
    expect(view.phase).toBe("done");
    expect(view.drafts).toEqual(["The Meadow"]);
    expect(view.diagnostics).toEqual(["fixed"]);
    expect(view.done?.title).toBe("The Bass Guitar Ballad");
  });

  it("ignores everything after the first terminal event — including a duplicate", () => {
    const afterDone = run([{ type: "submit" }, event(done), event(failed), event(stage), event({ ...done, title: "Other" })]);
    expect(afterDone.phase).toBe("done");
    expect(afterDone.done?.title).toBe("The Bass Guitar Ballad");
    const afterFail = run([{ type: "submit" }, event(failed), event(done)]);
    expect(afterFail.phase).toBe("failed");
    expect(afterFail.error).toBe(FORGE_ERROR_MESSAGES.E_NO_VALID_CAMPAIGN);
  });

  it("resumes, refuses and resets", () => {
    expect(run([{ type: "resume", generationId: "g", stage: "DRAFTING" }])).toMatchObject({ phase: "forging", generationId: "g" });
    expect(run([{ type: "submit" }, { type: "refused", message: "no" }])).toMatchObject({ phase: "failed", error: "no" });
    expect(run([{ type: "submit" }, { type: "reset" }])).toEqual(IDLE_FORGE);
    expect(run([{ type: "submit" }, event({ type: "pending", generationId: "g2" })]).generationId).toBe("g2");
  });

  it("never shows a raw code", () => {
    expect(forgeErrorMessage("E_SOMETHING_NEW")).toBe(FORGE_ERROR_MESSAGES.E_UNKNOWN);
  });
});

function streamOf(chunks: string[], { error = false } = {}): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let index = 0;
  // Pull-based, so queued chunks are read BEFORE the error lands, as on a real socket.
  return new ReadableStream({
    pull(controller) {
      if (index < chunks.length) controller.enqueue(encoder.encode(chunks[index++]!));
      else if (error) controller.error(new Error("socket hang up"));
      else controller.close();
    },
  });
}

describe("readForgeStream", () => {
  it("delivers validated events and stops at the first terminal one", async () => {
    const seen: ForgeWireEvent[] = [];
    const wire = [encodeSse("forge", accepted), encodeSse("forge", stage), encodeSse("forge", done), encodeSse("forge", done)].join("");
    const outcome = await readForgeStream(streamOf([wire.slice(0, 17), wire.slice(17, 90), wire.slice(90)]), (e) => seen.push(e));
    expect(seen.map((e) => e.type)).toEqual(["accepted", "stage", "done"]);
    expect(outcome).toEqual({ terminal: done, generationId: "gen1", malformed: 0 });
  });

  it("drops malformed and unknown frames instead of trusting them", async () => {
    const seen: ForgeWireEvent[] = [];
    const wire = [
      "event: forge\ndata: {not json\n\n",
      encodeSse("forge", { type: "done", generationId: "g", campaignId: "c" }), // missing fields
      encodeSse("forge", { ...stage, extra: "field" }),
      encodeSse("other", accepted),
      encodeSse("forge", failed),
    ].join("");
    const outcome = await readForgeStream(streamOf([wire]), (e) => seen.push(e));
    expect(seen).toEqual([failed]);
    expect(outcome.malformed).toBe(3);
  });

  it("reports a disconnect as no terminal event, with the generation it learned", async () => {
    const outcome = await readForgeStream(streamOf([encodeSse("forge", accepted), "event: forge\ndata: {\"type\":"], { error: true }), () => undefined);
    expect(outcome).toEqual({ terminal: null, generationId: "gen1", malformed: 0 });
  });

  it("reports a stream that simply ends early", async () => {
    const outcome = await readForgeStream(streamOf([encodeSse("forge", accepted), encodeSse("forge", stage)]), () => undefined);
    expect(outcome.terminal).toBeNull();
    expect(outcome.generationId).toBe("gen1");
  });

  it("parses a final frame that lacks its blank line", async () => {
    const outcome = await readForgeStream(streamOf([`event: forge\ndata: ${JSON.stringify(done)}`]), () => undefined);
    expect(outcome.terminal).toEqual(done);
    expect(parseForgeData("[]")).toBeNull();
  });
});
