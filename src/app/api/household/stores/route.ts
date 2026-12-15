import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/require-session";
import { MAX_STORES, MAX_STORE_NAME, NO_STORE, newStoreId, parseStores, type Store } from "@/lib/grocery";

// The household's own grocery stores. A household starts with none, and the
// grocery list is then one plain list. The first store is where new items go.

const schema = z.object({
  stores: z
    .array(z.object({ id: z.string().max(40).optional(), label: z.string().trim().min(1).max(MAX_STORE_NAME) }))
    .max(MAX_STORES),
});

export async function GET() {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const h = await db.household.findUnique({ where: { id: session.user.householdId }, select: { storesJson: true } });
  return NextResponse.json({ stores: parseStores(h?.storesJson) });
}

// Saves the whole list, in order. A store that is left out is removed, and
// anything listed under it moves to "no store" so nothing disappears.
export async function PUT(req: Request) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const householdId = session.user.householdId;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: `Up to ${MAX_STORES} stores, each name up to ${MAX_STORE_NAME} characters.` },
      { status: 400 }
    );
  }

  const h = await db.household.findUnique({ where: { id: householdId }, select: { storesJson: true } });
  const before = parseStores(h?.storesJson);

  const stores: Store[] = [];
  for (const s of parsed.data.stores) {
    if (stores.some((x) => x.label.toLowerCase() === s.label.toLowerCase())) continue; // same name twice
    const kept = before.find((b) => b.id === s.id && !stores.some((x) => x.id === b.id));
    const id = kept ? kept.id : newStoreId(s.label, [...before, ...stores].map((x) => x.id));
    stores.push({ id, label: s.label });
  }

  const removed = before.filter((b) => !stores.some((s) => s.id === b.id)).map((b) => b.id);
  await db.$transaction([
    db.household.update({
      where: { id: householdId },
      data: { storesJson: stores.length > 0 ? JSON.stringify(stores) : null },
    }),
    ...(removed.length > 0
      ? [
          db.groceryItem.updateMany({ where: { householdId, store: { in: removed } }, data: { store: NO_STORE } }),
          db.archivedGroceryItem.updateMany({ where: { householdId, store: { in: removed } }, data: { store: NO_STORE } }),
        ]
      : []),
  ]);

  return NextResponse.json({ stores });
}
