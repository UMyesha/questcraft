/**
 * The `window.__questcraft` debug handle (deviation D-007).
 *
 * E2E needs a handle on the running game to assert player position, collision
 * and camera snapping — things a canvas screenshot cannot check. Ordinary
 * development and production builds must not expose it.
 *
 * The gate reads `NEXT_PUBLIC_E2E`, which Next inlines at BUILD time: an
 * ordinary build compiles the check to `undefined === "1"`, so the handle is
 * never installed. Only a build made with `npm run build:e2e` carries it.
 *
 * The flag value is shared with src/lib/env.ts, which uses the same signal to
 * permit the fixture campaign generator in a production E2E build.
 */

export const E2E_FLAG_VALUE = "1";

/** True only for an explicit E2E build. */
export function isDebugHandleEnabled(flag: string | undefined = process.env.NEXT_PUBLIC_E2E): boolean {
  return flag === E2E_FLAG_VALUE;
}

export interface DebugHandleTarget<TGame> {
  __questcraft?: { game: TGame };
}

/** Installs the handle, or does nothing at all when the flag is absent. */
export function exposeDebugHandle<TGame>(
  target: DebugHandleTarget<TGame>,
  game: TGame,
  enabled: boolean = isDebugHandleEnabled(),
): boolean {
  if (!enabled) return false;
  target.__questcraft = { game };
  return true;
}

export function clearDebugHandle<TGame>(target: DebugHandleTarget<TGame>): void {
  delete target.__questcraft;
}
