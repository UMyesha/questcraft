import { collectEnvErrors, formatEnvErrors } from "@/lib/env";

/**
 * Server startup: validate the environment contract once. Errors name variables
 * only, never values, so they are safe to log. They are reported rather than
 * fatal, because every consumer already degrades safely (an `llm` setting
 * without a key, or a fixture in public production, falls back to the template).
 */
export function register(): void {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const errors = collectEnvErrors(process.env, "runtime");
  if (errors.length > 0) console.error(`[env] configuration problems:\n${formatEnvErrors(errors)}`);
}
