import { PrismaClient } from "@prisma/client";

/**
 * One Prisma client per process.
 *
 * Next's dev server re-evaluates modules on every hot reload, which would open a
 * new connection pool each time; the globalThis cache prevents that.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
