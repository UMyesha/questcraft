import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { isSerializationFailure } from "./prismaErrors";
import { MAX_SERIALIZATION_ATTEMPTS, withRetry } from "./retry";

/**
 * The one transactional entry point.
 *
 * Quest completion reads the prerequisite graph, decides availability from it,
 * and then writes based on that decision — a read-write dependency that only
 * Serializable isolation protects. Anything weaker lets two interleaved
 * completions each see a world in which their own write was legal.
 *
 * PostgreSQL pays for that guarantee by aborting one of the conflicting
 * transactions with `40001`, so the retry is part of the design rather than a
 * safety net bolted on afterwards.
 */

export type Tx = Prisma.TransactionClient;

export interface SerializableOptions {
  readonly maxAttempts?: number;
  readonly onRetry?: (attempt: number, error: unknown) => void;
}

export async function runSerializable<T>(
  work: (tx: Tx, attempt: number) => Promise<T>,
  options: SerializableOptions = {},
): Promise<T> {
  return withRetry(
    (attempt) =>
      db.$transaction((tx) => work(tx, attempt), { isolationLevel: "Serializable" }),
    {
      isRetryable: isSerializationFailure,
      maxAttempts: options.maxAttempts ?? MAX_SERIALIZATION_ATTEMPTS,
      ...(options.onRetry ? { onRetry: options.onRetry } : {}),
    },
  );
}
