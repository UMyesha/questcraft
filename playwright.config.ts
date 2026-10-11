import { defineConfig, devices } from "@playwright/test";

/**
 * E2E scaffold. Runs against a production build (`npm run build` first).
 * The pinned-container visual-regression suite described in docs/PLAN.md §S
 * is added in Phase 9; Phase 0 only proves the harness works.
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Build WITH the E2E flag: NEXT_PUBLIC_E2E is inlined at build time, so
    // `next start` cannot add the window.__questcraft handle afterwards (D-007).
    command: `npm run build:e2e && npm run start -- --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
