import { describe, expect, it } from "vitest";
import {
  E2E_FLAG_VALUE,
  clearDebugHandle,
  exposeDebugHandle,
  isDebugHandleEnabled,
  type DebugHandleTarget,
} from "./debugHandle";

const game = { id: "fake-game" };
const target = (): DebugHandleTarget<typeof game> => ({});

describe("isDebugHandleEnabled", () => {
  it("is enabled only by the exact E2E flag value", () => {
    expect(isDebugHandleEnabled(E2E_FLAG_VALUE)).toBe(true);
  });

  it.each([undefined, "", "0", "true", "yes", "2", " 1"])("is disabled for %p", (flag) => {
    expect(isDebugHandleEnabled(flag)).toBe(false);
  });
});

describe("exposeDebugHandle", () => {
  it("does NOT expose the handle without the flag", () => {
    // The guarantee for ordinary development and production builds.
    const window = target();
    expect(exposeDebugHandle(window, game, false)).toBe(false);
    expect(window.__questcraft).toBeUndefined();
    expect("__questcraft" in window).toBe(false);
  });

  it("exposes the handle with the flag", () => {
    const window = target();
    expect(exposeDebugHandle(window, game, true)).toBe(true);
    expect(window.__questcraft).toEqual({ game });
  });

  it.each([undefined, "0", "true"])("stays hidden when the env flag is %p", (flag) => {
    const window = target();
    exposeDebugHandle(window, game, isDebugHandleEnabled(flag));
    expect(window.__questcraft).toBeUndefined();
  });

  it("appears when the env flag is exactly \"1\"", () => {
    const window = target();
    exposeDebugHandle(window, game, isDebugHandleEnabled("1"));
    expect(window.__questcraft?.game).toBe(game);
  });
});

describe("clearDebugHandle", () => {
  it("removes the handle on teardown", () => {
    const window = target();
    exposeDebugHandle(window, game, true);
    clearDebugHandle(window);
    expect(window.__questcraft).toBeUndefined();
    expect("__questcraft" in window).toBe(false);
  });

  it("is safe when no handle was installed", () => {
    const window = target();
    expect(() => clearDebugHandle(window)).not.toThrow();
  });
});
