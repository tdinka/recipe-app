import { NextResponse } from "next/server";
import { sendPushToHousehold } from "@/lib/push";
import { requireSession } from "@/lib/require-session";
import { isDemoHousehold } from "@/lib/demo";

// Sends a test notification to the caller's own household's devices. Protected by the login wall.
export async function POST() {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (isDemoHousehold(session.user.householdId)) {
    return NextResponse.json({ error: "Alerts aren't available in the demo." }, { status: 403 });
  }

  const sent = await sendPushToHousehold(session.user.householdId, {
    title: "Grocery alerts are on 🎉",
    body: "This is a test. Real alerts will list the new items.",
    url: "/",
  });
  if (sent === 0) {
    return NextResponse.json({ error: "No devices received it" }, { status: 500 });
  }
  return NextResponse.json({ sent });
}
