/**
 * Bounded retry for serialization failures.
 *
 * A Serializable transaction may be aborted by PostgreSQL with `40001` purely
 * because another transaction interleaved with it — the work was valid, the
 * schedule was not. Without a retry here, a double-clicked Complete ships
 * intermittent 500s that only appear under concurrency, which is the worst kind
 * of bug to find later.
 *
 * Deliberately generic and dependency-free: the decision of WHAT is retryable
 * is injected, so this control flow is unit-tested without a database, and a
 * non-serialization failure can never be swallowed by an accidental broad
 * catch. Retrying a constraint violation or a bug would just do the wrong thing
 * three times.
 */

export const MAX_SERIALIZATION_ATTEMPTS = 3;

export class RetryExhaustedError extends Error {
  readonly code = "E_RETRY_EXHAUSTED";
  constructor(
    readonly attempts: number,
    readonly lastError: unknown,
  ) {
    super(`Gave up after ${attempts} serialization attempts`);
    this.name = "RetryExhaustedError";
  }
}

export interface RetryOptions {
  readonly maxAttempts?: number;
  /** True only for failures where re-running the identical work may succeed. */
  readonly isRetryable: (error: unknown) => boolean;
  /** Observability hook; also what the tests assert the attempt sequence with. */
  readonly onRetry?: (attempt: number, error: unknown) => void;
}

/**
 * Runs `work` until it succeeds or the attempt budget is spent. `work` receives
 * the 1-based attempt number. Anything `isRetryable` rejects is rethrown
 * immediately, unchanged.
 */
export async function withRetry<T>(
  work: (attempt: number) => Promise<T>,
  options: RetryOptions,
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? MAX_SERIALIZATION_ATTEMPTS);
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await work(attempt);
    } catch (error) {
      // Not a serialization problem: this is a real failure and the caller must
      // see it as it happened, not three times over.
      if (!options.isRetryable(error)) throw error;
      lastError = error;
      options.onRetry?.(attempt, error);
    }
  }

  throw new RetryExhaustedError(maxAttempts, lastError);
}
