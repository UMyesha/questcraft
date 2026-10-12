import { auth } from "./auth";
import { UnauthorizedError } from "./ownership";

/**
 * The session gateway.
 *
 * Ownership is ALWAYS derived from the authenticated server session, never from
 * a client-supplied id: actions call `requireUserId()` and pass the result to a
 * service, which scopes its query with `ownedCharacterWhere()`. There is no
 * scattered `userId === something` comparison anywhere else.
 */

export { NotFoundError, UnauthorizedError, ownedCharacterByIdWhere, ownedCharacterWhere } from "./ownership";

export async function getSessionUserId(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ?? null;
}

export async function requireUserId(): Promise<string> {
  const userId = await getSessionUserId();
  if (!userId) throw new UnauthorizedError();
  return userId;
}
