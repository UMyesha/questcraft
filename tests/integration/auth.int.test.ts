import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { verifyPassword } from "@/server/password";
import { signUpUser } from "@/server/services/userService";
import { db, resetDatabase, uniqueEmail } from "./helpers";

const PASSWORD = "a-sufficiently-long-password";

describe("sign-up and credential storage", () => {
  beforeEach(resetDatabase);
  afterAll(async () => {
    await resetDatabase();
    await db.$disconnect();
  });

  it("creates a user and returns no secret material", async () => {
    const email = uniqueEmail();
    const result = await signUpUser({ email, password: PASSWORD, name: "Nin" });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.email).toBe(email);
    // The returned object has exactly these keys — no hash, ever.
    expect(Object.keys(result.value).sort()).toEqual(["email", "id"]);
  });

  it("stores a bcrypt hash, never the plaintext", async () => {
    const email = uniqueEmail();
    await signUpUser({ email, password: PASSWORD });

    const row = await db.user.findUnique({ where: { email }, select: { passwordHash: true } });
    expect(row?.passwordHash).toBeTruthy();
    expect(row?.passwordHash).not.toBe(PASSWORD);
    expect(row?.passwordHash?.startsWith("$2")).toBe(true);
    expect(JSON.stringify(row)).not.toContain(PASSWORD);
  });

  it("stores a hash that verifies the original password and rejects others", async () => {
    const email = uniqueEmail();
    await signUpUser({ email, password: PASSWORD });
    const row = await db.user.findUnique({ where: { email }, select: { passwordHash: true } });

    expect(await verifyPassword(PASSWORD, row!.passwordHash as string)).toBe(true);
    expect(await verifyPassword("not the password", row!.passwordHash as string)).toBe(false);
  });

  it("normalises the email so case cannot create a duplicate account", async () => {
    const email = uniqueEmail();
    await signUpUser({ email: email.toUpperCase(), password: PASSWORD });
    expect(await db.user.count({ where: { email } })).toBe(1);
  });

  it("refuses a duplicate email", async () => {
    const email = uniqueEmail();
    await signUpUser({ email, password: PASSWORD });
    const second = await signUpUser({ email, password: "another-long-password" });

    expect(second).toEqual({ ok: false, error: "E_EMAIL_TAKEN" });
    expect(await db.user.count({ where: { email } })).toBe(1);
  });

  it("rejects weak or malformed input without touching the database", async () => {
    expect(await signUpUser({ email: "not-an-email", password: PASSWORD })).toEqual({
      ok: false,
      error: "E_INVALID_INPUT",
    });
    expect(await signUpUser({ email: uniqueEmail(), password: "short" })).toEqual({
      ok: false,
      error: "E_INVALID_INPUT",
    });
    expect(await db.user.count()).toBe(0);
  });

  it("creates no character automatically — awakening is a deliberate step", async () => {
    const email = uniqueEmail();
    await signUpUser({ email, password: PASSWORD });
    expect(await db.character.count()).toBe(0);
  });
});
