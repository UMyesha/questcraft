import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Integration tests run against a REAL PostgreSQL.
 *
 * Mocking Prisma here would defeat the purpose: these tests exist to prove
 * database behaviour — CHECK constraints, partial unique indexes, foreign keys,
 * cascades and ownership scoping. Unit/domain tests stay database-free in
 * vitest.config.ts.
 */
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.int.test.ts"],
    setupFiles: ["tests/integration/setup.ts"],
    // These files share one database and truncate between tests, so they must
    // not run concurrently with each other.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
