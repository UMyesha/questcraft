import { PrismaAdapter } from "@auth/prisma-adapter";
import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import GitHub from "next-auth/providers/github";
import { db } from "./db";
import { credentialsSchema } from "./validation";
import { verifyPassword, wastePasswordTime } from "./password";

/**
 * Auth.js v5.
 *
 * JWT sessions, because the Credentials provider requires them; the Prisma
 * adapter still persists users and OAuth account links.
 *
 * GitHub is registered only when its environment variables exist, so a local or
 * CI run without OAuth credentials boots cleanly instead of throwing at import.
 * Credentials is the deterministic path used by integration and E2E tests —
 * there is no test-only bypass that could exist in a production build.
 */
function githubProvider() {
  const clientId = process.env.AUTH_GITHUB_ID;
  const clientSecret = process.env.AUTH_GITHUB_SECRET;
  if (!clientId || !clientSecret) return [];
  return [GitHub({ clientId, clientSecret, allowDangerousEmailAccountLinking: false })];
}

export const authConfig: NextAuthConfig = {
  adapter: PrismaAdapter(db),
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  // Self-hosted: the app is served behind our own origin (Docker, Railway,
  // 127.0.0.1 in tests) rather than a platform that sets this automatically.
  // Auth.js otherwise rejects those hosts with UntrustedHost.
  trustHost: true,
  providers: [
    ...githubProvider(),
    Credentials({
      name: "Guild credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;
        const { email, password } = parsed.data;

        const user = await db.user.findUnique({
          where: { email },
          select: { id: true, email: true, name: true, passwordHash: true },
        });

        // Spend the same time whether or not the account exists.
        if (!user?.passwordHash) {
          await wastePasswordTime(password);
          return null;
        }
        if (!(await verifyPassword(password, user.passwordHash))) return null;

        // Note what is returned: never the hash.
        return { id: user.id, email: user.email, name: user.name };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },
    session({ session, token }) {
      if (token.sub && session.user) session.user.id = token.sub;
      return session;
    },
  },
};

export const { handlers, auth, signIn, signOut } = NextAuth(authConfig);
