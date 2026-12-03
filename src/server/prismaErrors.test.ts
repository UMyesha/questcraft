import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  SERIALIZATION_FAILURE,
  isForeignKeyViolation,
  isSerializationFailure,
  isUniqueViolation,
} from "./prismaErrors";

const known = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError("database said no", {
    code,
    clientVersion: "test",
    ...(meta ? { meta } : {}),
  });

describe("isUniqueViolation", () => {
  it("recognises P2002 and nothing else", () => {
    expect(isUniqueViolation(known("P2002"))).toBe(true);
    expect(isUniqueViolation(known("P2003"))).toBe(false);
    expect(isUniqueViolation(new Error("P2002"))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });
});

describe("isForeignKeyViolation", () => {
  it("recognises P2003 and nothing else", () => {
    expect(isForeignKeyViolation(known("P2003"))).toBe(true);
    expect(isForeignKeyViolation(known("P2002"))).toBe(false);
  });
});

describe("isSerializationFailure", () => {
  it("recognises Prisma's write-conflict code", () => {
    expect(isSerializationFailure(known("P2034"))).toBe(true);
  });

  it("recognises the SQLSTATE carried in meta", () => {
    expect(isSerializationFailure(known("P2010", { code: SERIALIZATION_FAILURE }))).toBe(true);
  });

  it("recognises a raw driver error that mentions the SQLSTATE", () => {
    expect(
      isSerializationFailure(
        new Error("could not serialize access due to read/write dependencies (40001)"),
      ),
    ).toBe(true);
  });

  it("rejects ordinary failures, which must never be retried", () => {
    expect(isSerializationFailure(known("P2002"))).toBe(false);
    expect(isSerializationFailure(new Error("unique constraint violated"))).toBe(false);
    expect(isSerializationFailure(new TypeError("cannot read properties of undefined"))).toBe(false);
    expect(isSerializationFailure(undefined)).toBe(false);
  });

  it("uses the real SQLSTATE value", () => {
    expect(SERIALIZATION_FAILURE).toBe("40001");
  });
});
