import type { DefaultSession } from "next-auth";

/** Carries the database user id onto the session, set by the jwt/session callbacks. */
declare module "next-auth" {
  interface Session {
    user: {
      id: string;
    } & DefaultSession["user"];
  }
}

export {};
