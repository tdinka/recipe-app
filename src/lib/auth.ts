import { type NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { db } from "@/lib/db";
import { DEMO_EMAIL, DEMO_HOUSEHOLD_ID } from "@/lib/constants";
import { DEMO_NAME, resetDemoIfDue } from "@/lib/demo";
import { completeSignup, normalizeEmail, redeemLoginCode } from "@/lib/login-code";

export const authOptions: NextAuthOptions = {
  // Passed explicitly rather than relying on NextAuth's automatic env-var
  // detection, which can be unreliable in some hosting environments even
  // when NEXTAUTH_SECRET is genuinely set.
  secret: process.env.NEXTAUTH_SECRET,
  // Stay signed in on a device for 90 days before a new code is needed.
  session: { strategy: "jwt", maxAge: 90 * 24 * 60 * 60 },
  pages: {
    signIn: "/login",
  },
  providers: [
    CredentialsProvider({
      name: "Email and one-time code",
      credentials: {
        email: { label: "Email", type: "email" },
        code: { label: "Code", type: "text" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.code) return null;
        const email = normalizeEmail(credentials.email);

        // The public demo: anyone may come in, no code checked. Each arrival also
        // makes sure tonight's wipe-and-refill has happened.
        if (email === DEMO_EMAIL) {
          try {
            await resetDemoIfDue();
          } catch (err) {
            console.error("Demo reset failed", err);
          }
          const demo = await db.user.findUnique({ where: { email: DEMO_EMAIL } });
          if (!demo || demo.householdId !== DEMO_HOUSEHOLD_ID) return null;
          return { id: demo.id, email: demo.email, name: demo.name, householdId: demo.householdId, householdName: DEMO_NAME };
        }

        // The code emailed by /api/auth/send-code (or by the sign-up form) must match.
        const redeemed = await redeemLoginCode(email, credentials.code);
        if (!redeemed) return null;

        // A new account is only created now that the email is proven to be theirs.
        const user = redeemed.signup
          ? await completeSignup(email, redeemed.signup)
          : await db.user.findUnique({ where: { email }, include: { household: true } });
        if (!user) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          householdId: user.householdId,
          householdName: user.household.name,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = (user as any).id;
        token.householdId = (user as any).householdId;
        token.householdName = (user as any).householdName;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as any).id = token.id;
        (session.user as any).householdId = token.householdId;
        (session.user as any).householdName = token.householdName;
      }
      return session;
    },
  },
};
