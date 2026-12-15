import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/require-session";

const manualItemSchema = z.object({
  name: z.string().min(1).max(120),
  quantity: z.string().max(60).nullable().optional(),
});

export async function GET() {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const items = await db.groceryItem.findMany({
    where: { householdId: session.user.householdId },
    orderBy: [{ checked: "asc" }, { createdAt: "asc" }],
  });

  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const householdId = session.user.householdId;

  const body = await req.json().catch(() => null);

  const manualParsed = manualItemSchema.safeParse(body);
  if (!manualParsed.success) {
    return NextResponse.json({ error: "Invalid grocery item." }, { status: 400 });
  }
  const item = await db.groceryItem.create({
    data: {
      name: manualParsed.data.name,
      quantity: manualParsed.data.quantity || null,
      householdId,
      source: "manual",
    },
  });
  return NextResponse.json({ item }, { status: 201 });
}

export async function DELETE() {
  // Clears every checked-off item — a "tidy up the list" action.
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  await db.groceryItem.deleteMany({ where: { householdId: session.user.householdId, checked: true } });
  return NextResponse.json({ ok: true });
}
