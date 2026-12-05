import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { DEMO_EMAIL } from "@/lib/constants";
import { householdForInvite, issueLoginCode, normalizeEmail } from "@/lib/login-code";
import { sendLoginCodeEmail } from "@/lib/email";

const schema = z.object({
  name: z.string().min(1, "Name is required").max(80),
  email: z.string().email(),
  mode: z.enum(["create", "join"]),
  householdName: z.string().max(80).optional(),
  inviteCode: z.string().max(40).optional(),
});

// First half of signing up: checks the form and emails a one-time code. Nothing is created
// yet. The account (and household) is made when the code is typed in (see lib/auth.ts).
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const { name, mode, householdName, inviteCode } = parsed.data;
  const email = normalizeEmail(parsed.data.email);

  if (email === DEMO_EMAIL || (await db.user.findUnique({ where: { email } }))) {
    return NextResponse.json({ error: "An account with that email already exists." }, { status: 409 });
  }

  if (mode === "create") {
    if (!householdName?.trim()) {
      return NextResponse.json({ error: "Household name is required." }, { status: 400 });
    }
  } else {
    if (!inviteCode) {
      return NextResponse.json({ error: "Invite code is required." }, { status: 400 });
    }
    if (!(await householdForInvite(inviteCode))) {
      return NextResponse.json({ error: "That invite code wasn't found." }, { status: 404 });
    }
  }

  const issued = await issueLoginCode(email, {
    name: name.trim(),
    mode,
    householdName: householdName?.trim(),
    inviteCode: inviteCode?.toUpperCase().trim(),
  });
  if ("error" in issued) return NextResponse.json({ error: issued.error }, { status: 429 });

  if (!(await sendLoginCodeEmail(email, issued.code))) {
    return NextResponse.json({ error: "We couldn't send the email just now. Try again in a minute." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
