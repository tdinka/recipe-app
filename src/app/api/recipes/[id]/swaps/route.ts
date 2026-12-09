import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/require-session";

const partSchema = z.object({
  quantity: z.string().max(20).nullable(),
  unit: z.string().max(30).nullable(),
  item: z.string().min(1).max(120),
});
const swapSchema = z.object({
  originalRaw: z.string().max(500),
  originalItem: z.string().max(200),
  parts: z.array(partSchema).max(3),
  how: z.string().max(240),
  steps: z.array(z.number().int().min(0)).max(100),
});
// Keys are ingredient row numbers.
const schema = z.object({ swaps: z.record(z.string().regex(/^\d{1,3}$/), swapSchema) });

// Saves tonight's "I'm out" swaps for a recipe (all of them at once; an empty list clears them).
// Only the swap overlay changes: the recipe's own ingredients are never touched.
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || Object.keys(parsed.data.swaps).length > 60) {
    return NextResponse.json({ error: "Those swaps couldn't be saved." }, { status: 400 });
  }
  const swaps = parsed.data.swaps;
  const none = Object.keys(swaps).length === 0;

  const recipe = await db.recipe.findFirst({
    where: { id: params.id, householdId: session.user.householdId },
    select: { id: true, updatedAt: true },
  });
  if (!recipe) return NextResponse.json({ error: "Recipe not found." }, { status: 404 });

  await db.recipe.update({
    where: { id: recipe.id },
    data: {
      swapsJson: none ? null : JSON.stringify(swaps),
      swapsSavedAt: none ? null : new Date(),
      // A temporary swap isn't an edit, so the recipe's "last edited" time stays put.
      updatedAt: recipe.updatedAt,
    },
  });

  return NextResponse.json({ swaps });
}
