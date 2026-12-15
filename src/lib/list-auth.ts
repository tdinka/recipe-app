import { db } from "@/lib/db";
import { parseStores, type Store } from "@/lib/grocery";

// The family list link works without a login: the secret token in the URL
// is what identifies the household.
export async function householdFromToken(token: string) {
  if (!token || token.length < 10) return null;
  return db.household.findUnique({
    where: { listToken: token },
    select: { id: true, name: true, storesJson: true },
  });
}

/** The stores a household has set up (none for a new household). */
export async function householdStores(householdId: string): Promise<Store[]> {
  const h = await db.household.findUnique({ where: { id: householdId }, select: { storesJson: true } });
  return parseStores(h?.storesJson);
}

export const ITEM_SELECT = {
  id: true,
  name: true,
  quantity: true,
  section: true,
  store: true,
} as const;
