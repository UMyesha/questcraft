import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Loads .env for test processes.
 *
 * Next and the Prisma CLI read .env on their own; plain Vitest and the
 * Playwright runner do not, and adding dotenv just for this is not worth a
 * dependency. CI supplies DATABASE_URL through the job environment, which
 * always wins.
 */
export function loadEnvFile(): void {
  if (process.env.DATABASE_URL) return;

  const envPath = fileURLToPath(new URL("../../.env", import.meta.url));
  if (!existsSync(envPath)) return;

  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1] as string;
    if (process.env[key] !== undefined) continue;
    process.env[key] = (match[2] as string).trim().replace(/^["']|["']$/g, "");
  }
}

export function requireDatabaseUrl(): string {
  loadEnvFile();
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("Tests need DATABASE_URL (start docker compose, or set it in CI)");
  }
  return url;
}
