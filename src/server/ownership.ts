/**
 * The ownership primitives — pure, and deliberately free of any Auth.js import.
 *
 * Services and the snapshot adapter depend on these; only `authz.ts` depends on
 * the session. That keeps the single source of ownership truth importable from a
 * plain Node test (and from anywhere else) without dragging in the web
 * framework.
 */

export class UnauthorizedError extends Error {
  readonly code = "E_UNAUTHORIZED";
  constructor(message = "Not signed in") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class NotFoundError extends Error {
  readonly code = "E_NOT_FOUND";
  constructor(message = "Not found") {
    super(message);
    this.name = "NotFoundError";
  }
}

/**
 * A character is reachable only through its owner, so a leaked character id is
 * useless on its own.
 */
export function ownedCharacterWhere(userId: string): { userId: string } {
  return { userId };
}

/** Scopes a query by character id AND owner — ids alone never grant access. */
export function ownedCharacterByIdWhere(
  userId: string,
  characterId: string,
): { id: string; userId: string } {
  return { id: characterId, userId };
}
