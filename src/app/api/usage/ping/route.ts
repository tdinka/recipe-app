import { NextResponse } from "next/server";
import { requireSession } from "@/lib/require-session";
import { recordUsage } from "@/lib/usage";

export const dynamic = "force-dynamic";

// POST: "this household opened the app today". Sent once a day per device by UsagePing.
export async function POST() {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  await recordUsage(session.user.householdId, "open");
  return NextResponse.json({ ok: true });
}
