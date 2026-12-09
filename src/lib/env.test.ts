import { describe, expect, it } from "vitest";
import {
  DEFAULT_CAMPAIGN_GENERATOR,
  DEFAULT_FORGE_PACE_MS,
  MAX_FORGE_PACE_MS,
  collectEnvErrors,
  resolveForgePace,
  formatEnvErrors,
  resolveCampaignGenerator,
  type EnvSource,
} from "./env";

const PRODUCTION_RUNTIME: EnvSource = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://questcraft:questcraft@db:5432/questcraft",
  AUTH_SECRET: "s".repeat(32),
};

const variables = (env: EnvSource, context: "build" | "runtime") =>
  collectEnvErrors(env, context).map((error) => error.variable);

describe("resolveCampaignGenerator", () => {
  it("defaults to template when unset or blank", () => {
    expect(DEFAULT_CAMPAIGN_GENERATOR).toBe("template");
    expect(resolveCampaignGenerator({})).toBe("template");
    expect(resolveCampaignGenerator({ CAMPAIGN_GENERATOR: "  " })).toBe("template");
  });

  it("returns known generators and null for anything else", () => {
    expect(resolveCampaignGenerator({ CAMPAIGN_GENERATOR: "llm" })).toBe("llm");
    expect(resolveCampaignGenerator({ CAMPAIGN_GENERATOR: "fixture" })).toBe("fixture");
    expect(resolveCampaignGenerator({ CAMPAIGN_GENERATOR: "TEMPLATE" })).toBeNull();
    expect(resolveCampaignGenerator({ CAMPAIGN_GENERATOR: "mock" })).toBeNull();
  });
});

describe("collectEnvErrors", () => {
  it("accepts an empty environment at build time", () => {
    expect(collectEnvErrors({}, "build")).toEqual([]);
  });

  it("accepts a complete production runtime using the template default", () => {
    expect(collectEnvErrors(PRODUCTION_RUNTIME, "runtime")).toEqual([]);
  });

  it("rejects an unknown generator", () => {
    expect(variables({ CAMPAIGN_GENERATOR: "mock" }, "build")).toEqual(["CAMPAIGN_GENERATOR"]);
  });

  describe("fixture generator guard", () => {
    it("rejects fixture in a production runtime", () => {
      const errors = collectEnvErrors({ ...PRODUCTION_RUNTIME, CAMPAIGN_GENERATOR: "fixture" }, "runtime");
      expect(errors).toHaveLength(1);
      expect(errors[0]?.variable).toBe("CAMPAIGN_GENERATOR");
      expect(errors[0]?.message).toContain("template");
    });

    it("rejects fixture in a production build", () => {
      expect(variables({ NODE_ENV: "production", CAMPAIGN_GENERATOR: "fixture" }, "build")).toEqual([
        "CAMPAIGN_GENERATOR",
      ]);
    });

    it("allows fixture in production builds made for E2E", () => {
      expect(
        collectEnvErrors({ ...PRODUCTION_RUNTIME, CAMPAIGN_GENERATOR: "fixture", NEXT_PUBLIC_E2E: "1" }, "runtime"),
      ).toEqual([]);
    });

    it("still rejects fixture in production when E2E is explicitly off", () => {
      expect(
        variables({ ...PRODUCTION_RUNTIME, CAMPAIGN_GENERATOR: "fixture", NEXT_PUBLIC_E2E: "0" }, "runtime"),
      ).toEqual(["CAMPAIGN_GENERATOR"]);
    });

    it("allows fixture outside production", () => {
      expect(collectEnvErrors({ NODE_ENV: "test", CAMPAIGN_GENERATOR: "fixture" }, "runtime")).toEqual([]);
      expect(collectEnvErrors({ NODE_ENV: "development", CAMPAIGN_GENERATOR: "fixture" }, "runtime")).toEqual([]);
    });
  });

  it("requires an API key for the llm generator", () => {
    expect(variables({ CAMPAIGN_GENERATOR: "llm" }, "build")).toEqual(["CAMPAIGN_GENERATOR"]);
    expect(collectEnvErrors({ CAMPAIGN_GENERATOR: "llm", ANTHROPIC_API_KEY: "key" }, "build")).toEqual([]);
    // Phase 6 selected Anthropic as the provider: an OpenAI key alone cannot serve it.
    expect(variables({ CAMPAIGN_GENERATOR: "llm", OPENAI_API_KEY: "key" }, "build")).toEqual(["CAMPAIGN_GENERATOR"]);
  });

  it("validates the optional LLM model, effort and forge pacing", () => {
    expect(collectEnvErrors({ CAMPAIGN_LLM_MODEL: "claude-opus-5-5", CAMPAIGN_LLM_EFFORT: "medium", FORGE_PACE_MS: "0" }, "build")).toEqual([]);
    expect(variables({ CAMPAIGN_LLM_MODEL: "gpt-5" }, "build")).toEqual(["CAMPAIGN_LLM_MODEL"]);
    expect(variables({ CAMPAIGN_LLM_EFFORT: "max" }, "build")).toEqual(["CAMPAIGN_LLM_EFFORT"]);
    expect(variables({ FORGE_PACE_MS: "-1" }, "build")).toEqual(["FORGE_PACE_MS"]);
    expect(variables({ FORGE_PACE_MS: "5000" }, "build")).toEqual(["FORGE_PACE_MS"]);
  });

  it("resolves forge pacing with a bounded default", () => {
    expect(resolveForgePace({})).toBe(DEFAULT_FORGE_PACE_MS);
    expect(resolveForgePace({ FORGE_PACE_MS: "0" })).toBe(0);
    expect(resolveForgePace({ FORGE_PACE_MS: "9999" })).toBe(MAX_FORGE_PACE_MS);
    expect(resolveForgePace({ FORGE_PACE_MS: "soon" })).toBe(DEFAULT_FORGE_PACE_MS);
  });

  it("requires DATABASE_URL and AUTH_SECRET at production runtime but not at build time", () => {
    expect(variables({ NODE_ENV: "production" }, "runtime")).toEqual(["DATABASE_URL", "AUTH_SECRET"]);
    expect(collectEnvErrors({ NODE_ENV: "production" }, "build")).toEqual([]);
  });

  it("validates DATABASE_URL and AUTH_SECRET formats whenever they are set", () => {
    expect(variables({ DATABASE_URL: "mysql://db/questcraft" }, "build")).toEqual(["DATABASE_URL"]);
    expect(variables({ AUTH_SECRET: "too-short" }, "build")).toEqual(["AUTH_SECRET"]);
  });

  it("requires the GitHub OAuth id and secret together", () => {
    expect(variables({ AUTH_GITHUB_ID: "id" }, "build")).toEqual(["AUTH_GITHUB_SECRET"]);
    expect(variables({ AUTH_GITHUB_SECRET: "secret" }, "build")).toEqual(["AUTH_GITHUB_ID"]);
    expect(collectEnvErrors({ AUTH_GITHUB_ID: "id", AUTH_GITHUB_SECRET: "secret" }, "build")).toEqual([]);
  });

  it("rejects NEXT_PUBLIC_E2E values other than 0 or 1", () => {
    expect(variables({ NEXT_PUBLIC_E2E: "true" }, "build")).toEqual(["NEXT_PUBLIC_E2E"]);
  });

  it("never includes a variable's value in its errors", () => {
    const sentinel = "SENTINEL-VALUE-must-not-leak";
    const errors = collectEnvErrors(
      {
        NODE_ENV: "production",
        CAMPAIGN_GENERATOR: `fixture-${sentinel}`,
        DATABASE_URL: `mysql://${sentinel}`,
        AUTH_SECRET: sentinel.slice(0, 10),
        AUTH_GITHUB_ID: sentinel,
        NEXT_PUBLIC_E2E: sentinel,
      },
      "runtime",
    );
    expect(errors.length).toBeGreaterThan(0);
    expect(JSON.stringify(errors)).not.toContain(sentinel);
    expect(formatEnvErrors(errors)).not.toContain(sentinel);
    expect(formatEnvErrors(errors)).not.toContain(sentinel.slice(0, 10));
  });
});
