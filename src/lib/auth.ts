import { type NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { DEMO_EMAIL, DEMO_HOUSEHOLD_ID } from "@/lib/constants";
import { DEMO_NAME, resetDemoIfDue } from "@/lib/demo";

export const authOptions: NextAuthOptions = {
  // Passed explicitly rather than relying on NextAuth's automatic env-var
  // detection, which can be unreliable in some hosting environments even
  // when NEXTAUTH_SECRET is genuinely set.
  secret: process.env.NEXTAUTH_SECRET,
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  providers: [
    CredentialsProvider({
      name: "Email and password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        // The public demo: anyone may come in, no password checked. Each arrival also
        // makes sure tonight's wipe-and-refill has happened.
        if (credentials.email.toLowerCase().trim() === DEMO_EMAIL) {
          try {
            await resetDemoIfDue();
          } catch (err) {
            console.error("Demo reset failed", err);
          }
          const demo = await db.user.findUnique({ where: { email: DEMO_EMAIL } });
          if (!demo || demo.householdId !== DEMO_HOUSEHOLD_ID) return null;
          return { id: demo.id, email: demo.email, name: demo.name, householdId: demo.householdId, householdName: DEMO_NAME };
        }

        const user = await db.user.findUnique({
          where: { email: credentials.email.toLowerCase().trim() },
          include: { household: true },
        });
        if (!user) return null;

        const valid = await bcrypt.compare(credentials.password, user.passwordHash);
        if (!valid) return null;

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
