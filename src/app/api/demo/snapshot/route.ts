import { NextResponse } from "next/server";
import { requireSession } from "@/lib/require-session";
import { demoStatus, snapshotToDemo } from "@/lib/demo";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET: may this household update the public demo, and when was it last updated?
export async function GET() {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  return NextResponse.json(await demoStatus(session.user.householdId));
}

// POST: copy this household's current content into the public demo.
export async function POST() {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const status = await demoStatus(session.user.householdId);
  if (!status.owner) return NextResponse.json({ error: "Only the demo's owner can update it." }, { status: 403 });

  try {
    await snapshotToDemo(session.user.householdId);
    return NextResponse.json(await demoStatus(session.user.householdId));
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Couldn't update the demo. Nothing was changed; try again." }, { status: 500 });
  }
}
