import { compare, hash } from "bcryptjs";

/**
 * Password hashing for the credentials provider.
 *
 * Plaintext passwords are never stored, logged, returned to a client, or placed
 * in a snapshot. Hashes never leave the server either: no query that can reach a
 * client selects `passwordHash`.
 */

const ROUNDS = 12;

/** bcrypt silently truncates beyond 72 bytes, so the limit is explicit. */
export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 72;

/**
 * A valid bcrypt hash of a value no user can supply. Used to spend the same time
 * verifying a missing account as a real one, so timing cannot enumerate users.
 */
const DUMMY_HASH = "$2b$12$C6UzMDM.H6dfI/f/IKcEe.Cb1PGOA7xMSXJd0xGLQgMdLlJDQJz7u";

export async function hashPassword(plain: string): Promise<string> {
  return hash(plain, ROUNDS);
}

export async function verifyPassword(plain: string, passwordHash: string): Promise<boolean> {
  return compare(plain, passwordHash);
}

/** Constant-ish work for a user that does not exist or has no credentials. */
export async function wastePasswordTime(plain: string): Promise<false> {
  await compare(plain, DUMMY_HASH);
  return false;
}
