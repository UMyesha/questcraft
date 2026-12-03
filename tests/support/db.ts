import { PrismaClient } from "@prisma/client";
import { requireDatabaseUrl } from "./env";

requireDatabaseUrl();

/**
 * One Prisma client for test processes — both the Vitest integration runs and
 * the Playwright runner, which uses it to plant a campaign for a freshly
 * signed-up account. Phase 6 will create campaigns through the product; until
 * then the test has to put one there.
 */
export const db = new PrismaClient();
