import { describe, expect, it, vi } from "vitest";
import { MAX_SERIALIZATION_ATTEMPTS, RetryExhaustedError, withRetry } from "./retry";

class Serialization extends Error {
  constructor() {
    super("40001");
  }
}

const isRetryable = (error: unknown) => error instanceof Serialization;

describe("withRetry", () => {
  it("runs the work once when it succeeds", async () => {
    const work = vi.fn().mockResolvedValue("done");
    await expect(withRetry(work, { isRetryable })).resolves.toBe("done");
    expect(work).toHaveBeenCalledTimes(1);
    expect(work).toHaveBeenCalledWith(1);
  });

  it("retries a serialization failure and returns the later success", async () => {
    const work = vi
      .fn()
      .mockRejectedValueOnce(new Serialization())
      .mockResolvedValue("second time");

    await expect(withRetry(work, { isRetryable })).resolves.toBe("second time");
    expect(work).toHaveBeenCalledTimes(2);
    // The work is told which attempt it is on, so a caller can log it.
    expect(work).toHaveBeenNthCalledWith(2, 2);
  });

  it("gives up after three attempts by default", async () => {
    const work = vi.fn().mockRejectedValue(new Serialization());

    await expect(withRetry(work, { isRetryable })).rejects.toBeInstanceOf(RetryExhaustedError);
    expect(work).toHaveBeenCalledTimes(MAX_SERIALIZATION_ATTEMPTS);
    expect(MAX_SERIALIZATION_ATTEMPTS).toBe(3);
  });

  it("carries the last failure on the exhaustion error", async () => {
    const final = new Serialization();
    const work = vi.fn().mockRejectedValue(final);

    await expect(withRetry(work, { isRetryable })).rejects.toMatchObject({
      code: "E_RETRY_EXHAUSTED",
      attempts: 3,
      lastError: final,
    });
  });

  it("rethrows a non-serialization failure immediately, unchanged", async () => {
    // Retrying a constraint violation or a bug would just do the wrong thing
    // three times, and would hide the real error behind a retry wrapper.
    const real = new Error("unique constraint violated");
    const work = vi.fn().mockRejectedValue(real);

    await expect(withRetry(work, { isRetryable })).rejects.toBe(real);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it("does not retry a non-serialization failure that follows a retryable one", async () => {
    const real = new Error("boom");
    const work = vi.fn().mockRejectedValueOnce(new Serialization()).mockRejectedValue(real);

    await expect(withRetry(work, { isRetryable })).rejects.toBe(real);
    expect(work).toHaveBeenCalledTimes(2);
  });

  it("reports every retry, so a storm is observable", async () => {
    const onRetry = vi.fn();
    const work = vi
      .fn()
      .mockRejectedValueOnce(new Serialization())
      .mockRejectedValueOnce(new Serialization())
      .mockResolvedValue("ok");

    await withRetry(work, { isRetryable, onRetry });
    expect(onRetry.mock.calls.map((call) => call[0])).toEqual([1, 2]);
  });

  it("honours a custom attempt budget", async () => {
    const work = vi.fn().mockRejectedValue(new Serialization());
    await expect(withRetry(work, { isRetryable, maxAttempts: 5 })).rejects.toBeInstanceOf(
      RetryExhaustedError,
    );
    expect(work).toHaveBeenCalledTimes(5);
  });

  it("always makes at least one attempt", async () => {
    const work = vi.fn().mockResolvedValue("ok");
    await expect(withRetry(work, { isRetryable, maxAttempts: 0 })).resolves.toBe("ok");
    expect(work).toHaveBeenCalledTimes(1);
  });
});
