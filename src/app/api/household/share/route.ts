import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { db } from "@/lib/db";
import { isDemoOrTemplate } from "@/lib/demo";
import { randomUUID } from "crypto";

export async function GET() {
  const session = await getServerSession(authOptions);
  const householdId = (session?.user as any)?.householdId;

  if (!householdId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const household = await db.household.findUnique({
    where: { id: householdId },
    select: { shareEnabled: true, shareToken: true },
  });

  if (!household) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json(household);
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const householdId = (session?.user as any)?.householdId;

  if (!householdId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { action } = await req.json();

  // Anyone can use the demo, so it must not be a way to publish pages on this site.
  // Turning a link off is always allowed. Same rule and wording as one recipe's share link.
  if (isDemoOrTemplate(householdId) && action !== "disable") {
    return NextResponse.json({ error: "Sharing is turned off in the demo. It works in your own recipe box." }, { status: 403 });
  }

  const data: { shareEnabled?: boolean; shareToken?: string } = {};
  if (action === "enable") data.shareEnabled = true;
  if (action === "disable") data.shareEnabled = false;
  if (action === "regenerate") data.shareToken = randomUUID();

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  const household = await db.household.update({
    where: { id: householdId },
    data,
  });

  return NextResponse.json({
    shareEnabled: household.shareEnabled,
    shareToken: household.shareToken,
  });
}
