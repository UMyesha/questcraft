import { describe, expect, it, vi } from "vitest";
import {
  POSITION_PERSIST_DEBOUNCE_MS,
  TILE_REPORT_INTERVAL_MS,
  createDebouncer,
  createTileThrottle,
  type Timers,
} from "./timing";

describe("createTileThrottle", () => {
  it("reports the first tile immediately", () => {
    const throttle = createTileThrottle(250);
    expect(throttle.update(0, 5, 5)).toEqual({ tileX: 5, tileY: 5 });
  });

  it("stays silent while the player stands still", () => {
    const throttle = createTileThrottle(250);
    throttle.update(0, 5, 5);
    expect(throttle.update(1000, 5, 5)).toBeNull();
    expect(throttle.update(99_999, 5, 5)).toBeNull();
  });

  it("stays silent inside the interval even while moving", () => {
    const throttle = createTileThrottle(250);
    throttle.update(0, 5, 5);
    expect(throttle.update(100, 6, 5)).toBeNull();
    expect(throttle.update(249, 7, 5)).toBeNull();
  });

  it("reports again once the interval has passed and the tile changed", () => {
    const throttle = createTileThrottle(250);
    throttle.update(0, 5, 5);
    expect(throttle.update(250, 6, 5)).toEqual({ tileX: 6, tileY: 5 });
  });

  it("collapses a 60fps walk into roughly 4 reports per second", () => {
    const throttle = createTileThrottle(250);
    let reports = 0;
    // One second of play: a frame every ~16.7ms, a new tile every ~4 frames.
    for (let frame = 0; frame < 60; frame++) {
      const now = frame * (1000 / 60);
      if (throttle.update(now, Math.floor(frame / 4), 10)) reports += 1;
    }
    expect(reports).toBeLessThanOrEqual(5);
    expect(reports).toBeGreaterThanOrEqual(4);
  });

  it("uses ~4Hz by default", () => {
    expect(TILE_REPORT_INTERVAL_MS).toBe(250);
  });

  it("forgets its history on reset", () => {
    const throttle = createTileThrottle(250);
    throttle.update(0, 5, 5);
    throttle.reset();
    expect(throttle.update(1, 5, 5)).toEqual({ tileX: 5, tileY: 5 });
  });
});

describe("createDebouncer", () => {
  const fakeTimers = () => {
    let queued: { handler: () => void; handle: number } | null = null;
    let nextHandle = 1;
    const timers: Timers = {
      setTimeout(handler) {
        const handle = nextHandle++;
        queued = { handler, handle };
        return handle;
      },
      clearTimeout(handle) {
        if (queued?.handle === handle) queued = null;
      },
    };
    return {
      timers,
      fire() {
        const pending = queued;
        queued = null;
        pending?.handler();
      },
      get scheduled() {
        return queued !== null;
      },
    };
  };

  it("runs once after the delay", () => {
    const run = vi.fn();
    const clock = fakeTimers();
    const debouncer = createDebouncer(5000, run, clock.timers);

    debouncer.schedule({ tileX: 1, tileY: 1 });
    expect(run).not.toHaveBeenCalled();

    clock.fire();
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith({ tileX: 1, tileY: 1 });
  });

  it("keeps only the latest value when rescheduled", () => {
    const run = vi.fn();
    const clock = fakeTimers();
    const debouncer = createDebouncer(5000, run, clock.timers);

    debouncer.schedule({ tileX: 1, tileY: 1 });
    debouncer.schedule({ tileX: 2, tileY: 2 });
    debouncer.schedule({ tileX: 3, tileY: 3 });
    clock.fire();

    // A walk across the map persists once, not once per step.
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith({ tileX: 3, tileY: 3 });
  });

  it("never leaves two timers running", () => {
    const clock = fakeTimers();
    const debouncer = createDebouncer(5000, vi.fn(), clock.timers);

    debouncer.schedule({ tileX: 1, tileY: 1 });
    debouncer.schedule({ tileX: 2, tileY: 2 });
    clock.fire();

    expect(clock.scheduled).toBe(false);
  });

  it("flushes a pending value immediately", () => {
    const run = vi.fn();
    const clock = fakeTimers();
    const debouncer = createDebouncer(5000, run, clock.timers);

    debouncer.schedule({ tileX: 4, tileY: 4 });
    debouncer.flush();

    expect(run).toHaveBeenCalledWith({ tileX: 4, tileY: 4 });
    expect(debouncer.pending).toBe(false);
    expect(clock.scheduled).toBe(false);
  });

  it("flushing with nothing pending does nothing", () => {
    const run = vi.fn();
    const debouncer = createDebouncer(5000, run, fakeTimers().timers);
    debouncer.flush();
    expect(run).not.toHaveBeenCalled();
  });

  it("cancels without running — a stale write must not cross sessions", () => {
    const run = vi.fn();
    const clock = fakeTimers();
    const debouncer = createDebouncer(5000, run, clock.timers);

    debouncer.schedule({ tileX: 9, tileY: 9 });
    debouncer.cancel();
    clock.fire();

    expect(run).not.toHaveBeenCalled();
    expect(debouncer.pending).toBe(false);
  });

  it("reports whether a write is pending", () => {
    const clock = fakeTimers();
    const debouncer = createDebouncer(5000, vi.fn(), clock.timers);

    expect(debouncer.pending).toBe(false);
    debouncer.schedule({ tileX: 1, tileY: 1 });
    expect(debouncer.pending).toBe(true);
    clock.fire();
    expect(debouncer.pending).toBe(false);
  });

  it("defaults to a ~5s persistence delay", () => {
    expect(POSITION_PERSIST_DEBOUNCE_MS).toBe(5000);
  });
});
