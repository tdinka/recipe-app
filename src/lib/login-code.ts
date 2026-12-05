import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { db } from "@/lib/db";
import { isDemoOrTemplate } from "@/lib/demo";

// How sign-in works: the person types their email, we email a 6-digit code, and typing
// that code back signs them in. No passwords.
const CODE_MINUTES = 10;
// Wrong guesses allowed before a code stops working.
const MAX_ATTEMPTS = 5;
// One email address can ask for a new code this often...
const RESEND_SECONDS = 60;
// ...and at most this many per hour.
const MAX_PER_HOUR = 5;
// A ceiling across everyone, so nobody can use the app to send piles of email.
const MAX_PER_HOUR_EVERYONE = 60;

// What the sign-up form asked for, kept until the code proves the email is theirs.
export type PendingSignup = {
  name: string;
  mode: "create" | "join";
  householdName?: string;
  inviteCode?: string;
};

export function normalizeEmail(email: string) {
  return email.toLowerCase().trim();
}

function hashCode(email: string, code: string) {
  return createHmac("sha256", process.env.NEXTAUTH_SECRET || "")
    .update(`${email}:${code}`)
    .digest("hex");
}

// Makes a new code for this email. Returns the code to send, or a message explaining why not.
export async function issueLoginCode(
  email: string,
  signup?: PendingSignup
): Promise<{ code: string } | { error: string; recent?: true }> {
  const now = Date.now();
  const hourAgo = new Date(now - 60 * 60 * 1000);

  // Old codes are only kept for an hour, to count how many were asked for.
  await db.loginCode.deleteMany({ where: { createdAt: { lt: hourAgo } } });

  const recent = await db.loginCode.findMany({
    where: { email, createdAt: { gte: hourAgo } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (recent[0] && now - recent[0].createdAt.getTime() < RESEND_SECONDS * 1000) {
    return { error: "We just sent a code. Give it a minute before asking for another.", recent: true };
  }
  if (recent.length >= MAX_PER_HOUR) {
    return { error: "Too many codes for this email. Try again in an hour." };
  }
  if ((await db.loginCode.count({ where: { createdAt: { gte: hourAgo } } })) >= MAX_PER_HOUR_EVERYONE) {
    return { error: "Sign-in is busy right now. Try again in a little while." };
  }

  // Only the newest code works.
  await db.loginCode.updateMany({ where: { email, expiresAt: { gt: new Date() } }, data: { expiresAt: new Date() } });

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.loginCode.create({
    data: {
      email,
      codeHash: hashCode(email, code),
      expiresAt: new Date(now + CODE_MINUTES * 60 * 1000),
      signupJson: signup ? JSON.stringify(signup) : null,
    },
  });
  return { code };
}

// Checks a typed code. A code works once. Returns null when it's wrong, expired or used up.
export async function redeemLoginCode(email: string, typed: string): Promise<{ signup: PendingSignup | null } | null> {
  const code = typed.replace(/\D/g, "");
  if (code.length !== 6) return null;

  const row = await db.loginCode.findFirst({
    where: { email, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!row || row.attempts >= MAX_ATTEMPTS) return null;

  const matches = timingSafeEqual(Buffer.from(row.codeHash), Buffer.from(hashCode(email, code)));
  if (!matches) {
    await db.loginCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } });
    return null;
  }

  // Used: expire it (the row stays for an hour so the per-hour count still holds).
  const used = await db.loginCode.updateMany({
    where: { id: row.id, expiresAt: { gt: new Date() } },
    data: { expiresAt: new Date() },
  });
  if (used.count === 0) return null;

  let signup: PendingSignup | null = null;
  if (row.signupJson) {
    try {
      signup = JSON.parse(row.signupJson) as PendingSignup;
    } catch {
      return null;
    }
  }
  return { signup };
}

function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous chars
  let code = "";
  for (let i = 0; i < 6; i++) code += chars[randomInt(0, chars.length)];
  return code;
}

// The household an invite code belongs to, or null (the demo can't be joined).
export async function householdForInvite(inviteCode: string) {
  const household = await db.household.findUnique({ where: { inviteCode: inviteCode.toUpperCase().trim() } });
  if (!household || isDemoOrTemplate(household.id)) return null;
  return household;
}

// Creates the account (and household, when starting one) once the email has been proven.
export async function completeSignup(email: string, signup: PendingSignup) {
  const existing = await db.user.findUnique({ where: { email }, include: { household: true } });
  if (existing) return existing;

  if (signup.mode === "create") {
    if (!signup.householdName) return null;
    let code = generateInviteCode();
    // Extremely unlikely to collide, but guard anyway.
    for (let i = 0; i < 5 && (await db.household.findUnique({ where: { inviteCode: code } })); i++) {
      code = generateInviteCode();
    }
    const household = await db.household.create({
      data: { name: signup.householdName, inviteCode: code, users: { create: { name: signup.name, email } } },
      include: { users: { include: { household: true } } },
    });
    return household.users[0] ?? null;
  }

  const household = signup.inviteCode ? await householdForInvite(signup.inviteCode) : null;
  if (!household) return null;
  return db.user.create({
    data: { name: signup.name, email, householdId: household.id },
    include: { household: true },
  });
}
