import { db } from "@/lib/db";
import { ITEM_SELECT, householdStores } from "@/lib/list-auth";
import { NO_STORE, combineQuantities, guessSection, toNameKey, type Section } from "@/lib/grocery";

interface NewItem {
  name: string;
  quantity?: string | null;
  // One of the household's store ids. Anything else is treated as "not given".
  store?: string;
  section?: Section;
  source?: string;
  // Set for items added from the logged-in app, so no grocery alert goes out for them.
  skipAlert?: boolean;
}

// Adds an item to the family list. If it's already there for the same store,
// the quantities are combined instead of adding a second line. When no store
// is given (the "All" tab, Siri), an item already listed at any store counts,
// so "milk" doesn't end up on two stores' lists by accident. New items then go
// to the household's first store, or to no store when it hasn't set any up.
export async function addGroceryItem(householdId: string, input: NewItem) {
  const { name, quantity = null, section, source = "manual", skipAlert = false } = input;
  const stores = await householdStores(householdId);
  const picked = input.store && stores.some((s) => s.id === input.store) ? input.store : undefined;
  const store = picked ?? stores[0]?.id ?? NO_STORE;

  const existing = await db.groceryItem.findFirst({
    where: {
      householdId,
      checked: false,
      name: { equals: name, mode: "insensitive" },
      ...(picked ? { store: picked } : {}),
    },
    orderBy: { createdAt: "asc" },
  });
  if (existing) {
    const item = await db.groceryItem.update({
      where: { id: existing.id },
      data: { quantity: combineQuantities(existing.quantity, quantity) },
      select: ITEM_SELECT,
    });
    return { item, merged: true };
  }

  // Reuse the section from the last time this was bought (it may have been corrected by hand).
  const past = section
    ? null
    : await db.archivedGroceryItem.findUnique({
        where: { householdId_nameKey: { householdId, nameKey: toNameKey(name) } },
        select: { section: true },
      });

  const item = await db.groceryItem.create({
    data: {
      name,
      quantity: quantity || null,
      store,
      section: section ?? (past && past.section !== "Other" ? past.section : guessSection(name)),
      householdId,
      source,
      notifiedAt: skipAlert ? new Date() : null,
    },
    select: ITEM_SELECT,
  });
  return { item, merged: false };
}
