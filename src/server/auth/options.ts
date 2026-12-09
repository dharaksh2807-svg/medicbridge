import "server-only";
import { createHash } from "node:crypto";
import { consumeRateLimit } from "@/server/api/rate-limit";
import type { NextAuthOptions } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { credentialsSchema } from "@/contracts/auth";
import { getDb } from "@/server/db/client";
import { verifyPassword } from "./password";
import {
  EVALUATOR_EMAIL,
  evaluatorFacilityScope,
  getEvaluatorConfig,
} from "./evaluator-config";
// Same-cost hash evaluation for unknown users; not a usable demo credential.
const dummyHash = "scrypt:00000000000000000000000000000000:" + "00".repeat(64);
export const authOptions: NextAuthOptions = {
  secret: process.env.AUTH_SECRET,
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      name: "Demonstration account",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(input) {
        const parsed = credentialsSchema.safeParse({
          email: input?.email,
          password: input?.password,
        });
        if (!parsed.success || parsed.data.email === EVALUATOR_EMAIL)
          return null;
        const identity = createHash("sha256")
          .update(parsed.data.email)
          .digest("hex");
        if (
          !consumeRateLimit("login:global", 200) ||
          !consumeRateLimit(`login:${identity}`, 30)
        )
          return null;
        const user = await getDb().user.findUnique({
          where: { email: parsed.data.email },
        });
        const valid = await verifyPassword(
          parsed.data.password,
          user?.passwordHash ?? dummyHash,
        );
        if (!user?.active || !valid) return null;
        return { id: user.id, name: user.name, email: user.email };
      },
    }),
    Credentials({
      id: "evaluator",
      name: "Read-only synthetic demonstration",
      credentials: {},
      async authorize() {
        const config = getEvaluatorConfig();
        if (!config || !consumeRateLimit("login:evaluator", 30)) return null;
        // The caller cannot select an account or submit a privileged password.
        const user = await getDb().user.findUnique({
          where: { id: config.EVALUATOR_USER_ID },
          include: {
            userRole_user: { include: { role: true } },
            facilityMembership_user: { where: { active: true } },
          },
        });
        if (!user || !evaluatorFacilityScope(user)) return null;
        if (
          !(await verifyPassword(config.EVALUATOR_PASSWORD, user.passwordHash))
        )
          return null;
        return { id: user.id, name: user.name, email: user.email };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) token.sub = user.id;
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.sub) session.user.id = token.sub;
      return session;
    },
  },
  logger: {
    error() {
      console.error("Authentication request failed.");
    },
    warn() {},
    debug() {},
  },
};
