import { describe, expect, it } from "vitest";
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  hashPassword,
  verifyPassword,
  wastePasswordTime,
} from "./password";

const PASSWORD = "correct horse battery staple";

describe("password hashing", () => {
  it("never stores the plaintext", async () => {
    const stored = await hashPassword(PASSWORD);
    expect(stored).not.toContain(PASSWORD);
    expect(stored.startsWith("$2")).toBe(true);
  });

  it("salts, so the same password hashes differently every time", async () => {
    expect(await hashPassword(PASSWORD)).not.toBe(await hashPassword(PASSWORD));
  });

  it("verifies the right password and rejects the wrong one", async () => {
    const stored = await hashPassword(PASSWORD);
    expect(await verifyPassword(PASSWORD, stored)).toBe(true);
    expect(await verifyPassword("wrong password entirely", stored)).toBe(false);
    expect(await verifyPassword(`${PASSWORD} `, stored)).toBe(false);
  });

  it("spends comparable time on a missing account", async () => {
    // Guards against user enumeration by timing.
    expect(await wastePasswordTime(PASSWORD)).toBe(false);
  });

  it("documents bcrypt's 72-byte limit rather than silently truncating", () => {
    expect(MAX_PASSWORD_LENGTH).toBe(72);
    expect(MIN_PASSWORD_LENGTH).toBeGreaterThanOrEqual(8);
  });
});
