import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/require-session";

const favoriteSchema = z.object({ favorite: z.boolean() });

// The heart on a recipe. Unlike "Loved it" after cooking, a heart doesn't say the recipe has
// been cooked, so an untested AI recipe keeps its label.
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const parsed = favoriteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { favorite } = parsed.data;

  const { count } = await db.recipe.updateMany({
    where: { id: params.id, householdId: session.user.householdId },
    data: favorite ? { rating: 1, ratedAt: new Date() } : { rating: null, ratedAt: null, pinnedAt: null },
  });
  if (count === 0) return NextResponse.json({ error: "Recipe not found." }, { status: 404 });

  return NextResponse.json({ favorite });
}
