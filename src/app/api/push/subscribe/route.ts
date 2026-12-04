import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/require-session";
import { isDemoHousehold } from "@/lib/demo";

// Saves a device's push address. Protected by the login wall.
export async function POST(req: Request) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (isDemoHousehold(session.user.householdId)) {
    return NextResponse.json({ error: "Alerts aren't available in the demo." }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const endpoint = body?.endpoint;
  const p256dh = body?.keys?.p256dh;
  const auth = body?.keys?.auth;

  if (typeof endpoint !== "string" || typeof p256dh !== "string" || typeof auth !== "string") {
    return NextResponse.json({ error: "Invalid subscription" }, { status: 400 });
  }

  // The device is tied to the signed-in person's household, so it only gets that family's
  // alerts. Signing in as a different household on the same device moves it over.
  const householdId = session.user.householdId;
  await db.pushSubscription.upsert({
    where: { endpoint },
    update: { p256dh, auth, householdId },
    create: { endpoint, p256dh, auth, householdId },
  });

  return NextResponse.json({ ok: true });
}
