import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/require-session";

const ratingSchema = z.object({ rating: z.union([z.literal(1), z.literal(-1), z.null()]) });

// Thumbs up (1), thumbs down (-1), or clear the rating (null).
// Rating a recipe means the family has cooked it, so it also takes off the "AI-generated, untested" label.
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const parsed = ratingSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { rating } = parsed.data;

  const { count } = await db.recipe.updateMany({
    where: { id: params.id, householdId: session.user.householdId },
    data:
      rating === null
        ? { rating: null, ratedAt: null, pinnedAt: null } // pinnedAt: an old pin counts as a favorite
        : { rating, ratedAt: new Date(), aiGenerated: false },
  });
  if (count === 0) return NextResponse.json({ error: "Recipe not found." }, { status: 404 });

  return NextResponse.json({ rating });
}
