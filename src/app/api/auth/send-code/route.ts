import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { DEMO_EMAIL } from "@/lib/constants";
import { issueLoginCode, normalizeEmail } from "@/lib/login-code";
import { sendLoginCodeEmail } from "@/lib/email";

const schema = z.object({ email: z.string().email() });

// Emails a one-time sign-in code to an existing account.
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }
  const email = normalizeEmail(parsed.data.email);

  const user = email === DEMO_EMAIL ? null : await db.user.findUnique({ where: { email } });
  if (!user) {
    return NextResponse.json(
      { error: "There's no account with that email. Check the spelling, or choose Create an account." },
      { status: 404 }
    );
  }

  const issued = await issueLoginCode(email);
  if ("error" in issued) {
    // "recent" = a code went out under a minute ago and is still good.
    return NextResponse.json({ error: issued.error, recent: issued.recent ?? false }, { status: 429 });
  }

  if (!(await sendLoginCodeEmail(email, issued.code))) {
    return NextResponse.json({ error: "We couldn't send the email just now. Try again in a minute." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
