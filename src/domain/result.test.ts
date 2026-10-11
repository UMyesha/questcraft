import { describe, expect, it } from "vitest";
import { err, isErr, isOk, mapResult, ok, unwrapOr } from "./result";

describe("Result", () => {
  it("wraps success and failure", () => {
    expect(ok(1)).toEqual({ ok: true, value: 1 });
    expect(err("E_BOOM")).toEqual({ ok: false, error: "E_BOOM" });
  });

  it("narrows with the type guards", () => {
    expect(isOk(ok(1))).toBe(true);
    expect(isOk(err("E"))).toBe(false);
    expect(isErr(err("E"))).toBe(true);
    expect(isErr(ok(1))).toBe(false);
  });

  it("maps only the success branch", () => {
    expect(mapResult(ok(2), (n) => n * 3)).toEqual(ok(6));
    expect(mapResult(err<string>("E_BOOM"), (n: number) => n * 3)).toEqual(err("E_BOOM"));
  });

  it("unwraps with a fallback", () => {
    expect(unwrapOr(ok(5), 0)).toBe(5);
    expect(unwrapOr(err<string>("E_BOOM") as never, 0)).toBe(0);
  });
});
