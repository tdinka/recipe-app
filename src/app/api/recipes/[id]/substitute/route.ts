import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/require-session";
import { demoAiBlocked } from "@/lib/demo";
import type { ParsedIngredient } from "@/lib/ingredient-parser";
import { SubstitutionError, suggestSubstitutions } from "@/lib/substitutions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const schema = z.object({
  index: z.number().int().min(0),
  alsoOut: z.array(z.string().trim().max(200)).max(30).default([]),
});

// "I'm out of this": suggests what to use instead of one ingredient of a recipe.
// Nothing is saved here; the page keeps the chosen swap for tonight only.
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const householdId = session.user.householdId;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Something about that request wasn't right." }, { status: 400 });

  const recipe = await db.recipe.findFirst({
    where: { id: params.id, householdId },
    select: { title: true, ingredientsJson: true, instructionsJson: true },
  });
  if (!recipe) return NextResponse.json({ error: "Recipe not found." }, { status: 404 });

  const ingredients = JSON.parse(recipe.ingredientsJson) as ParsedIngredient[];
  if (!ingredients[parsed.data.index]) return NextResponse.json({ error: "That ingredient isn't in the recipe any more." }, { status: 400 });

  const [pantry, household] = await Promise.all([
    db.pantryItem.findMany({ where: { householdId }, select: { name: true }, orderBy: { createdAt: "desc" }, take: 120 }),
    db.household.findUnique({ where: { id: householdId }, select: { prefsDislikes: true, prefsDietGoals: true } }),
  ]);

  const demoLimit = demoAiBlocked(householdId, "swap");
  if (demoLimit) return NextResponse.json({ error: demoLimit }, { status: 429 });

  try {
    const suggestions = await suggestSubstitutions({
      title: recipe.title,
      ingredients,
      instructions: JSON.parse(recipe.instructionsJson) as string[],
      index: parsed.data.index,
      alsoOut: parsed.data.alsoOut.filter(Boolean),
      onHand: pantry.map((p) => p.name),
      dislikes: household?.prefsDislikes ?? null,
      dietGoals: household?.prefsDietGoals ?? null,
    });
    return NextResponse.json(suggestions);
  } catch (err) {
    if (err instanceof SubstitutionError) return NextResponse.json({ error: err.message }, { status: 422 });
    console.error(err);
    return NextResponse.json({ error: "Something went wrong finding a swap. Try again." }, { status: 500 });
  }
}
