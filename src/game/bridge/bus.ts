import type { GameCommand, GameEvent } from "./types";

/**
 * A tiny typed event bus.
 *
 * Why not Phaser's EventEmitter: it is owned by the Game instance, so it dies on
 * teardown and every React subscriber would need lifecycle-keyed
 * re-subscription. It is also structurally untyped (`emit(key, ...args: any[])`).
 * The bridge contract must outlive any particular Phaser instance.
 *
 * `on()` returns an unsubscribe closure — the only shape that composes with
 * useEffect cleanup without leaking.
 */

export type Handler<E> = (event: E) => void;

export interface TypedBus<E extends { type: string }> {
  emit<T extends E["type"]>(event: Extract<E, { type: T }>): void;
  on<T extends E["type"]>(type: T, handler: Handler<Extract<E, { type: T }>>): () => void;
  once<T extends E["type"]>(type: T, handler: Handler<Extract<E, { type: T }>>): () => void;
  off<T extends E["type"]>(type: T, handler: Handler<Extract<E, { type: T }>>): void;
  clear(): void;
  listenerCount(type?: E["type"]): number;
}

export interface TypedBusOptions {
  /** Where a throwing subscriber is reported. Defaults to console.error. */
  readonly onError?: (error: unknown, eventType: string) => void;
}

export function createTypedBus<E extends { type: string }>(options: TypedBusOptions = {}): TypedBus<E> {
  type AnyHandler = Handler<never>;
  const listeners = new Map<string, Set<AnyHandler>>();
  const report =
    options.onError ??
    ((error: unknown, eventType: string) => {
      console.error(`[bridge] listener for "${eventType}" threw`, error);
    });

  const add = (type: string, handler: AnyHandler): (() => void) => {
    const set = listeners.get(type) ?? new Set<AnyHandler>();
    set.add(handler);
    listeners.set(type, set);
    let removed = false;
    // Idempotent: calling the returned function twice must not remove a
    // later-registered identical handler.
    return () => {
      if (removed) return;
      removed = true;
      listeners.get(type)?.delete(handler);
    };
  };

  return {
    emit(event) {
      const set = listeners.get(event.type);
      if (!set || set.size === 0) return;
      // Iterate a copy: a handler may subscribe or unsubscribe during dispatch.
      for (const handler of [...set]) {
        try {
          (handler as Handler<typeof event>)(event);
        } catch (error) {
          // One bad subscriber must not stop the others or corrupt registration.
          report(error, event.type);
        }
      }
    },

    on(type, handler) {
      return add(type, handler as AnyHandler);
    },

    once(type, handler) {
      const unsubscribe = add(type, ((event: never) => {
        unsubscribe();
        (handler as Handler<never>)(event);
      }) as AnyHandler);
      return unsubscribe;
    },

    off(type, handler) {
      listeners.get(type)?.delete(handler as AnyHandler);
    },

    clear() {
      listeners.clear();
    },

    listenerCount(type) {
      if (type === undefined) {
        let total = 0;
        for (const set of listeners.values()) total += set.size;
        return total;
      }
      return listeners.get(type)?.size ?? 0;
    },
  };
}

/** Phaser → React. */
export const gameEvents: TypedBus<GameEvent> = createTypedBus<GameEvent>();

/** React → Phaser. */
export const gameCommands: TypedBus<GameCommand> = createTypedBus<GameCommand>();
