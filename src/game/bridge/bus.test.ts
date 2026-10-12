import { describe, expect, it, vi } from "vitest";
import { createTypedBus } from "./bus";
import type { GameEvent } from "./types";

const bus = () => createTypedBus<GameEvent>({ onError: () => {} });

describe("TypedBus", () => {
  it("delivers an event to its subscriber", () => {
    const events = bus();
    const handler = vi.fn();
    events.on("game:ready", handler);
    events.emit({ type: "game:ready" });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({ type: "game:ready" });
  });

  it("keeps event types separate", () => {
    const events = bus();
    const ready = vi.fn();
    const moved = vi.fn();
    events.on("game:ready", ready);
    events.on("game:player-moved", moved);

    events.emit({ type: "game:player-moved", tileX: 1, tileY: 2 });

    expect(moved).toHaveBeenCalledTimes(1);
    expect(ready).not.toHaveBeenCalled();
  });

  it("returns an unsubscribe suitable for useEffect cleanup", () => {
    const events = bus();
    const handler = vi.fn();
    const unsubscribe = events.on("game:ready", handler);

    unsubscribe();
    events.emit({ type: "game:ready" });

    expect(handler).not.toHaveBeenCalled();
    expect(events.listenerCount("game:ready")).toBe(0);
  });

  it("has an idempotent unsubscribe that cannot remove a later listener", () => {
    const events = bus();
    const first = vi.fn();
    const unsubscribe = events.on("game:ready", first);
    unsubscribe();
    unsubscribe();

    const second = vi.fn();
    events.on("game:ready", second);
    unsubscribe(); // must not remove `second`

    events.emit({ type: "game:ready" });
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("supports several subscribers for one type", () => {
    const events = bus();
    const a = vi.fn();
    const b = vi.fn();
    events.on("game:ready", a);
    events.on("game:ready", b);

    events.emit({ type: "game:ready" });

    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("fires `once` exactly once", () => {
    const events = bus();
    const handler = vi.fn();
    events.once("game:ready", handler);

    events.emit({ type: "game:ready" });
    events.emit({ type: "game:ready" });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(events.listenerCount("game:ready")).toBe(0);
  });

  it("can cancel a `once` before it fires", () => {
    const events = bus();
    const handler = vi.fn();
    events.once("game:ready", handler)();

    events.emit({ type: "game:ready" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("drops no event in a rapid burst", () => {
    const events = bus();
    const seen: number[] = [];
    events.on("game:player-moved", (event) => seen.push(event.tileX));

    for (let tileX = 0; tileX < 250; tileX++) {
      events.emit({ type: "game:player-moved", tileX, tileY: 0 });
    }

    expect(seen).toHaveLength(250);
    expect(seen[0]).toBe(0);
    expect(seen.at(-1)).toBe(249);
  });

  it("keeps working when a subscriber throws", () => {
    const onError = vi.fn();
    const events = createTypedBus<GameEvent>({ onError });
    const healthy = vi.fn();

    events.on("game:ready", () => {
      throw new Error("bad subscriber");
    });
    events.on("game:ready", healthy);

    events.emit({ type: "game:ready" });
    events.emit({ type: "game:ready" });

    // Registration is not corrupted: the healthy subscriber still gets both.
    expect(healthy).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenCalledTimes(2);
    expect(events.listenerCount("game:ready")).toBe(2);
  });

  it("tolerates a subscriber unsubscribing during dispatch", () => {
    const events = bus();
    const second = vi.fn();
    const unsubscribeSecond = events.on("game:ready", second);
    events.on("game:ready", () => unsubscribeSecond());

    expect(() => events.emit({ type: "game:ready" })).not.toThrow();
  });

  it("tolerates a subscriber subscribing during dispatch without re-entering", () => {
    const events = bus();
    const late = vi.fn();
    events.on("game:ready", () => {
      events.on("game:ready", late);
    });

    events.emit({ type: "game:ready" });
    // The new subscriber joins the NEXT dispatch, not this one.
    expect(late).not.toHaveBeenCalled();
    events.emit({ type: "game:ready" });
    expect(late).toHaveBeenCalled();
  });

  it("survives a StrictMode mount/cleanup/remount without duplicating listeners", () => {
    const events = bus();
    const handler = vi.fn();

    // What React 19 StrictMode does to an effect, twice over.
    const firstCleanup = events.on("game:ready", handler);
    firstCleanup();
    const secondCleanup = events.on("game:ready", handler);

    events.emit({ type: "game:ready" });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(events.listenerCount("game:ready")).toBe(1);
    secondCleanup();
    expect(events.listenerCount()).toBe(0);
  });

  it("clears every listener, leaving no leak across a GameHost teardown", () => {
    const events = bus();
    events.on("game:ready", vi.fn());
    events.on("game:player-moved", vi.fn());
    expect(events.listenerCount()).toBe(2);

    events.clear();

    expect(events.listenerCount()).toBe(0);
    expect(events.listenerCount("game:ready")).toBe(0);
  });

  it("emitting with no subscribers is a no-op", () => {
    const events = bus();
    expect(() => events.emit({ type: "game:error", message: "nobody listening" })).not.toThrow();
  });

  it("off() removes a specific handler", () => {
    const events = bus();
    const handler = vi.fn();
    events.on("game:ready", handler);
    events.off("game:ready", handler);

    events.emit({ type: "game:ready" });
    expect(handler).not.toHaveBeenCalled();
  });
});
