import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameHost, type GameFactory, type HostedGame } from "./GameHost";

/** Stands in for Phaser.Game; the real one needs a browser. */
function fakeGame() {
  return {
    destroy: vi.fn<(removeCanvas: boolean, noReturn?: boolean) => void>(),
    canvas: null,
  } satisfies HostedGame;
}

const parent = {} as HTMLElement;

describe("GameHost", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("creates exactly one game across a StrictMode mount/cleanup/mount cycle", async () => {
    const game = fakeGame();
    const factory = vi.fn(async () => game);
    const host = new GameHost(factory);

    // What React 19 StrictMode does in development, all in one tick.
    host.acquire(parent);
    host.release();
    host.acquire(parent);
    await host.whenReady();
    await vi.runAllTimersAsync();

    expect(factory).toHaveBeenCalledTimes(1);
    expect(game.destroy).not.toHaveBeenCalled();
    expect(host.isRunning).toBe(true);
  });

  it("destroys exactly once after the last release", async () => {
    const game = fakeGame();
    const host = new GameHost(async () => game);

    host.acquire(parent);
    await host.whenReady();
    host.release();
    expect(game.destroy).not.toHaveBeenCalled(); // deferred, not immediate

    await vi.runAllTimersAsync();
    expect(game.destroy).toHaveBeenCalledTimes(1);
    expect(game.destroy).toHaveBeenCalledWith(true);
    expect(host.isRunning).toBe(false);
  });

  it("does not tear down while another consumer still holds it", async () => {
    const game = fakeGame();
    const host = new GameHost(async () => game);

    host.acquire(parent);
    host.acquire(parent);
    await host.whenReady();
    host.release();
    await vi.runAllTimersAsync();

    expect(game.destroy).not.toHaveBeenCalled();
    expect(host.isRunning).toBe(true);
  });

  it("destroys a game that finished booting after it was released", async () => {
    const game = fakeGame();
    let resolveFactory: (value: HostedGame) => void = () => {};
    const host = new GameHost(() => new Promise<HostedGame>((resolve) => { resolveFactory = resolve; }));

    host.acquire(parent);
    host.release();
    await vi.runAllTimersAsync();
    resolveFactory(game); // chunk lands after the component is gone
    await host.whenReady();

    expect(game.destroy).toHaveBeenCalledTimes(1);
    expect(host.isRunning).toBe(false);
  });

  it("can be acquired again after a completed teardown", async () => {
    const first = fakeGame();
    const second = fakeGame();
    const factory = vi.fn<GameFactory>().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    const host = new GameHost(factory);

    host.acquire(parent);
    await host.whenReady();
    host.release();
    await vi.runAllTimersAsync();

    host.acquire(parent);
    await host.whenReady();

    expect(factory).toHaveBeenCalledTimes(2);
    expect(first.destroy).toHaveBeenCalledTimes(1);
    expect(host.isRunning).toBe(true);
  });

  it("never lets the refcount go negative", async () => {
    const game = fakeGame();
    const host = new GameHost(async () => game);

    host.release();
    host.release();
    host.acquire(parent);
    await host.whenReady();
    await vi.runAllTimersAsync();

    expect(host.isRunning).toBe(true);
    expect(game.destroy).not.toHaveBeenCalled();
  });
});
