import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";

// How far a household has got, for the welcome and "Getting started" cards.
export async function GET() {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const where = { householdId: session.user.householdId };
  const [recipes, planned, groceries, bought] = await Promise.all([
    db.recipe.count({ where }),
    db.mealPlanEntry.count({ where }),
    db.groceryItem.count({ where }),
    db.archivedGroceryItem.count({ where }),
  ]);
  return NextResponse.json({ recipes, planned: planned > 0, groceries: groceries + bought > 0 });
}
