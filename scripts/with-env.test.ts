import { describe, expect, it } from "vitest";
import { parseInvocation } from "./with-env";

describe("parseInvocation", () => {
  it("splits leading assignments from the command", () => {
    expect(parseInvocation(["NEXT_PUBLIC_E2E=1", "next", "build"])).toEqual({
      env: { NEXT_PUBLIC_E2E: "1" },
      command: "next",
      args: ["build"],
    });
  });

  it("accepts several assignments and empty values", () => {
    const parsed = parseInvocation(["A=1", "B=", "echo", "hi"]);
    expect(parsed.env).toEqual({ A: "1", B: "" });
    expect(parsed.command).toBe("echo");
  });

  it("stops at the first non-assignment so command flags are preserved", () => {
    const parsed = parseInvocation(["A=1", "npm", "run", "start", "--", "--port=3100"]);
    expect(parsed.env).toEqual({ A: "1" });
    expect(parsed.args).toEqual(["run", "start", "--", "--port=3100"]);
  });

  it("reports a missing command", () => {
    expect(parseInvocation(["A=1"]).command).toBeNull();
    expect(parseInvocation([]).command).toBeNull();
  });

  it("keeps '=' inside a value", () => {
    expect(parseInvocation(["URL=postgres://a:b@c/d?x=1", "node"]).env.URL).toBe("postgres://a:b@c/d?x=1");
  });
});
