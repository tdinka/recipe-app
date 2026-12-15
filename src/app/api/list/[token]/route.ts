import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { householdFromToken, ITEM_SELECT } from "@/lib/list-auth";
import { SECTIONS, parseStores } from "@/lib/grocery";
import { addGroceryItem } from "@/lib/grocery-add";

export const dynamic = "force-dynamic";

const addSchema = z.object({
  name: z.string().trim().min(1).max(120),
  quantity: z.string().trim().max(60).nullable().optional(),
  store: z.string().max(40).optional(),
  section: z.enum(SECTIONS).optional(),
});

export async function GET(_req: Request, { params }: { params: { token: string } }) {
  const household = await householdFromToken(params.token);
  if (!household) return NextResponse.json({ error: "List not found." }, { status: 404 });

  const items = await db.groceryItem.findMany({
    where: { householdId: household.id, checked: false },
    orderBy: { createdAt: "asc" },
    select: ITEM_SELECT,
  });

  return NextResponse.json({ items, stores: parseStores(household.storesJson) });
}

export async function POST(req: Request, { params }: { params: { token: string } }) {
  const household = await householdFromToken(params.token);
  if (!household) return NextResponse.json({ error: "List not found." }, { status: 404 });
  const householdId = household.id;

  const body = await req.json().catch(() => null);
  const parsed = addSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid item." }, { status: 400 });
  const { name, quantity, store, section } = parsed.data;

  const { item, merged } = await addGroceryItem(householdId, { name, quantity, store, section });
  return NextResponse.json(merged ? { item, merged } : { item }, { status: merged ? 200 : 201 });
}
