import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  /*
   * tsconfig.json keeps `jsx: "preserve"` because Next's own compiler wants the
   * JSX untouched. Vitest's transformer (Oxc, via Vite 8) honours that and then
   * fails to parse its own output, so the test transform is told explicitly to
   * compile JSX. Test files themselves use createElement; this is for the .tsx
   * components they import.
   */
  oxc: { jsx: { runtime: "automatic", importSource: "react" } },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    // Component tests use renderToStaticMarkup + createElement rather than JSX,
    // so no JSX transform (and no extra plugin) is needed in test files.
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text-summary"],
      // The gate that matters: the pure engine. A global target would be noise.
      include: ["src/domain/**/*.ts"],
      exclude: ["src/domain/**/*.test.ts"],
      thresholds: { statements: 95, branches: 95, functions: 95, lines: 95 },
    },
  },
});
