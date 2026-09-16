/**
 * QuestCraft's environment contract (docs/PLAN.md §T), validated by a pure function.
 *
 * `collectEnvErrors` never reads process.env and never echoes a value — every
 * error names the variable only, so the result is always safe to log. It is
 * wired into server startup alongside the first code that consumes these
 * variables (Phase 3); Phase 0 fixes the contract and its tests.
 */

export const CAMPAIGN_GENERATORS = ["template", "fixture", "llm"] as const;
export type CampaignGeneratorKind = (typeof CAMPAIGN_GENERATORS)[number];

/** The public product must respond to real goals without an API key. */
export const DEFAULT_CAMPAIGN_GENERATOR: CampaignGeneratorKind = "template";

/** `build` tolerates missing runtime secrets so `next build` works with placeholder env. */
export type EnvContext = "build" | "runtime";
export type EnvSource = Readonly<Record<string, string | undefined>>;

export interface EnvError {
  readonly variable: string;
  readonly message: string;
}

const MIN_AUTH_SECRET_LENGTH = 32;

function isSet(value: string | undefined): value is string {
  return value !== undefined && value.trim() !== "";
}

/** The configured generator, `template` when unset, or null when the value is not recognised. */
export function resolveCampaignGenerator(env: EnvSource): CampaignGeneratorKind | null {
  const raw = env.CAMPAIGN_GENERATOR;
  if (!isSet(raw)) return DEFAULT_CAMPAIGN_GENERATOR;
  return (CAMPAIGN_GENERATORS as readonly string[]).includes(raw) ? (raw as CampaignGeneratorKind) : null;
}

export function collectEnvErrors(env: EnvSource, context: EnvContext): EnvError[] {
  const errors: EnvError[] = [];
  const isProduction = env.NODE_ENV === "production";
  const e2e = env.NEXT_PUBLIC_E2E;

  if (isSet(e2e) && e2e !== "0" && e2e !== "1") {
    errors.push({ variable: "NEXT_PUBLIC_E2E", message: 'must be "0" or "1" when set' });
  }

  const generator = resolveCampaignGenerator(env);
  if (generator === null) {
    errors.push({
      variable: "CAMPAIGN_GENERATOR",
      message: `must be one of: ${CAMPAIGN_GENERATORS.join(", ")}`,
    });
  } else if (generator === "fixture" && isProduction && e2e !== "1") {
    // Fixtures return the same campaign whatever the visitor types, so they must
    // never reach the public app by accident.
    errors.push({
      variable: "CAMPAIGN_GENERATOR",
      message: '"fixture" is for seed and E2E builds only and cannot run in production; use "template"',
    });
  } else if (generator === "llm" && !isSet(env.ANTHROPIC_API_KEY) && !isSet(env.OPENAI_API_KEY)) {
    errors.push({
      variable: "CAMPAIGN_GENERATOR",
      message: '"llm" requires ANTHROPIC_API_KEY or OPENAI_API_KEY',
    });
  }

  const databaseUrl = env.DATABASE_URL;
  if (isSet(databaseUrl) && !/^postgres(?:ql)?:\/\//.test(databaseUrl)) {
    errors.push({ variable: "DATABASE_URL", message: "must be a postgres:// or postgresql:// URL" });
  }

  const authSecret = env.AUTH_SECRET;
  if (isSet(authSecret) && authSecret.length < MIN_AUTH_SECRET_LENGTH) {
    errors.push({
      variable: "AUTH_SECRET",
      message: `must be at least ${MIN_AUTH_SECRET_LENGTH} characters`,
    });
  }

  if (isSet(env.AUTH_GITHUB_ID) !== isSet(env.AUTH_GITHUB_SECRET)) {
    errors.push({
      variable: isSet(env.AUTH_GITHUB_ID) ? "AUTH_GITHUB_SECRET" : "AUTH_GITHUB_ID",
      message: "AUTH_GITHUB_ID and AUTH_GITHUB_SECRET must be set together",
    });
  }

  if (context === "runtime" && isProduction) {
    if (!isSet(databaseUrl)) errors.push({ variable: "DATABASE_URL", message: "is required in production" });
    if (!isSet(authSecret)) errors.push({ variable: "AUTH_SECRET", message: "is required in production" });
  }

  return errors;
}

export function formatEnvErrors(errors: readonly EnvError[]): string {
  return errors.map(({ variable, message }) => `${variable} ${message}`).join("\n");
}
