import { NextResponse } from "next/server";
import { requireSession } from "@/lib/require-session";
import { DEMO_TEMPLATE_ID, demoStatus } from "@/lib/demo";
import { DEMO_HOUSEHOLD_ID } from "@/lib/constants";
import { usageReport } from "@/lib/usage";

export const dynamic = "force-dynamic";

// GET: the usage report. Only for the app's owner, which is the household the public demo
// is copied from (the same test as the "Public demo" settings page).
export async function GET() {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const status = await demoStatus(session.user.householdId);
  if (!status.owner) return NextResponse.json({ error: "Not available." }, { status: 403 });
  return NextResponse.json(await usageReport(DEMO_HOUSEHOLD_ID, [DEMO_TEMPLATE_ID]));
}
