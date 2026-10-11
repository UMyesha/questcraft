/**
 * Owns the Phaser instance outside React.
 *
 * React 19 StrictMode mounts, cleans up, then mounts again in development. A
 * `new Phaser.Game()` inside useEffect therefore creates two canvases, two WebGL
 * contexts, and two RAF loops — and `game.destroy()` is not fully synchronous,
 * so destroy-then-create in the same tick races.
 *
 * The fix is a module-scope singleton with refcounting and *deferred* teardown:
 * acquire/release are synchronous (so counting is never racy), and the actual
 * destroy is pushed to the next macrotask, which a StrictMode remount cancels.
 * Only the Phaser import is async, guarded by a post-await refcount check.
 *
 * The game factory is injectable so GameHost.test.ts can simulate StrictMode
 * without a browser — this is the subtlest code in the project and it gets a
 * dedicated test.
 */

import { clearDebugHandle, exposeDebugHandle } from "./debugHandle";

export interface HostedGame {
  destroy(removeCanvas: boolean, noReturn?: boolean): void;
  readonly canvas?: HTMLCanvasElement | null;
}

declare global {
  interface Window {
    /** Debug/E2E handle, installed only in builds made with NEXT_PUBLIC_E2E=1 (D-007). */
    __questcraft?: { game: HostedGame };
  }
}

export type GameFactory = (parent: HTMLElement) => Promise<HostedGame>;

const createPhaserGame: GameFactory = async (parent) => {
  // Imported here, never at module scope: Phaser touches `window` on import and
  // this module is reachable from a server-rendered tree.
  //
  // Namespace import, not default: Phaser 3 has no ESM default export, so
  // `(await import("phaser")).default` is undefined under bundler interop.
  const [Phaser, { createGameConfig }] = await Promise.all([import("phaser"), import("./config")]);
  return new Phaser.Game(createGameConfig(Phaser, parent)) as unknown as HostedGame;
};

export class GameHost {
  private game: HostedGame | null = null;
  private initPromise: Promise<void> | null = null;
  private refs = 0;
  private teardownTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly factory: GameFactory = createPhaserGame) {}

  /** Call synchronously from useEffect. Safe to call twice in one tick. */
  acquire(parent: HTMLElement): void {
    this.refs += 1;
    if (this.teardownTimer !== null) {
      // A StrictMode remount landed before the deferred destroy ran: cancel it,
      // so the WebGL context is never actually torn down in development.
      clearTimeout(this.teardownTimer);
      this.teardownTimer = null;
    }
    if (this.game !== null) {
      this.reparent(parent);
      return;
    }
    this.initPromise ??= this.boot(parent);
  }

  /** Call synchronously from useEffect cleanup. */
  release(): void {
    // A stray release (more releases than acquires) must not schedule a
    // teardown: only the most recent timer handle is cancellable, so an
    // orphaned one would later destroy a game that is legitimately in use.
    if (this.refs === 0) return;
    this.refs -= 1;
    if (this.refs > 0) return;
    if (this.teardownTimer !== null) return;
    this.teardownTimer = setTimeout(() => this.destroyNow(), 0);
  }

  /** Resolves once the game exists (or immediately if it was released first). */
  async whenReady(): Promise<void> {
    await this.initPromise;
  }

  get isRunning(): boolean {
    return this.game !== null;
  }

  private async boot(parent: HTMLElement): Promise<void> {
    const game = await this.factory(parent);
    if (this.refs === 0) {
      // Released while the chunk was loading — don't leak a live game.
      game.destroy(true);
      this.initPromise = null;
      return;
    }
    this.game = game;
    // Gated on NEXT_PUBLIC_E2E (D-007): ordinary builds never expose it.
    if (typeof window !== "undefined") exposeDebugHandle(window, game);
  }

  private destroyNow(): void {
    this.teardownTimer = null;
    this.initPromise = null;
    this.game?.destroy(true);
    this.game = null;
    if (typeof window !== "undefined") clearDebugHandle(window);
  }

  private reparent(parent: HTMLElement): void {
    const canvas = this.game?.canvas;
    if (canvas && canvas.parentElement !== parent) parent.appendChild(canvas);
  }
}

export const gameHost = new GameHost();
