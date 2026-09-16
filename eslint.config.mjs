import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

/**
 * QuestCraft's one architectural rule (docs/PLAN.md): src/domain decides
 * everything about progression, so it stays pure — no database, no renderer,
 * no UI framework, and no app-layer folders. scripts/lint-rules.test.ts proves
 * this rule actually fires, so it cannot silently stop working.
 */
const DOMAIN_PURITY_MESSAGE =
  "src/domain must stay pure: no Prisma, Phaser, React, Next.js, or app-layer imports. Put I/O in src/server and rendering in src/game.";

const domainPurity = {
  files: ["src/domain/**/*.{ts,tsx}"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        paths: ["react", "react-dom", "next", "phaser", "@prisma/client"].map((name) => ({
          name,
          message: DOMAIN_PURITY_MESSAGE,
        })),
        patterns: [
          {
            group: ["react/*", "react-dom/*", "next/*", "phaser/*", "@prisma/*"],
            message: DOMAIN_PURITY_MESSAGE,
          },
          {
            group: [
              "@/app/*",
              "@/server/*",
              "@/game/*",
              "@/components/*",
              "@/ai/*",
              "**/app/**",
              "**/server/**",
              "**/game/**",
              "**/components/**",
              "**/ai/**",
            ],
            message: DOMAIN_PURITY_MESSAGE,
          },
        ],
      },
    ],
  },
};

const eslintConfig = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "coverage/**",
      "playwright-report/**",
      "test-results/**",
      "blob-report/**",
      "next-env.d.ts",
    ],
  },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  domainPurity,
];

export default eslintConfig;
