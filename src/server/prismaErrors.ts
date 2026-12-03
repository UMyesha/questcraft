import { Prisma } from "@prisma/client";

/** P2002 — a unique constraint rejected the write. */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/** P2003 — a foreign key rejected the write. */
export function isForeignKeyViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003";
}

/** PostgreSQL's serialization_failure SQLSTATE. */
export const SERIALIZATION_FAILURE = "40001";

/**
 * A Serializable transaction that PostgreSQL aborted because of the schedule
 * rather than the work — the one failure class it is correct to retry.
 *
 * Prisma reports this two ways depending on where it surfaces: as P2034 ("write
 * conflict or deadlock"), or as a raw driver error still carrying `40001`. Both
 * are checked, because relying on only one of them means the retry quietly
 * stops working after a Prisma upgrade.
 */
export function isSerializationFailure(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2034") return true;
    if (error.meta?.["code"] === SERIALIZATION_FAILURE) return true;
  }
  if (error instanceof Prisma.PrismaClientUnknownRequestError) {
    return error.message.includes(SERIALIZATION_FAILURE);
  }
  // A raw $executeRaw failure arrives as a plain error with the SQLSTATE in it.
  return error instanceof Error && error.message.includes(SERIALIZATION_FAILURE);
}
