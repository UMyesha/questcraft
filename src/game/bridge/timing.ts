/**
 * Throttle and debounce helpers for the position bridge.
 *
 * Movement happens at 60fps; the server must hear about it a few times a
 * minute. Phaser throttles tile reports to ~4Hz, React debounces persistence to
 * ~5s. Both are pure and injectable so the timing is testable without a game
 * loop or real clock.
 */

export const TILE_REPORT_INTERVAL_MS = 250; // ~4Hz
export const POSITION_PERSIST_DEBOUNCE_MS = 5_000;

export interface TilePosition {
  readonly tileX: number;
  readonly tileY: number;
}

export interface TileThrottle {
  /** Returns the tile to report, or null to stay silent. */
  update(now: number, tileX: number, tileY: number): TilePosition | null;
  reset(): void;
}

/**
 * Emits at most once per interval, and only when the tile actually changed —
 * standing still reports nothing at all.
 */
export function createTileThrottle(intervalMs: number = TILE_REPORT_INTERVAL_MS): TileThrottle {
  let lastEmitAt = Number.NEGATIVE_INFINITY;
  let lastTile: TilePosition | null = null;

  return {
    update(now, tileX, tileY) {
      if (lastTile !== null && lastTile.tileX === tileX && lastTile.tileY === tileY) return null;
      if (now - lastEmitAt < intervalMs) return null;
      lastEmitAt = now;
      lastTile = { tileX, tileY };
      return lastTile;
    },
    reset() {
      lastEmitAt = Number.NEGATIVE_INFINITY;
      lastTile = null;
    },
  };
}

export interface Timers {
  setTimeout(handler: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const systemTimers: Timers = {
  setTimeout: (handler, ms) => setTimeout(handler, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface Debouncer<T> {
  schedule(value: T): void;
  /** Runs any pending value immediately (e.g. on unmount). */
  flush(): void;
  /** Drops any pending value without running it. */
  cancel(): void;
  readonly pending: boolean;
}

/**
 * One pending write at a time: scheduling again replaces the value and restarts
 * the timer, so a walk across the map persists once rather than per step.
 */
export function createDebouncer<T>(
  delayMs: number,
  run: (value: T) => void,
  timers: Timers = systemTimers,
): Debouncer<T> {
  let handle: unknown = null;
  let queued: { value: T } | null = null;

  const clear = () => {
    if (handle !== null) timers.clearTimeout(handle);
    handle = null;
  };

  return {
    schedule(value) {
      queued = { value };
      clear();
      handle = timers.setTimeout(() => {
        handle = null;
        const pending = queued;
        queued = null;
        if (pending) run(pending.value);
      }, delayMs);
    },
    flush() {
      clear();
      const pending = queued;
      queued = null;
      if (pending) run(pending.value);
    },
    cancel() {
      clear();
      queued = null;
    },
    get pending() {
      return queued !== null;
    },
  };
}
