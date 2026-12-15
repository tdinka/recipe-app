import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/require-session";
import { addGroceryItem } from "@/lib/grocery-add";
import { buildChecklist, type ChecklistRecipe } from "@/lib/grocery-checklist";

export const dynamic = "force-dynamic";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// What to buy for one recipe (?recipeId=…&scale=…) or for the meals planned
// between two days (?start=…&end=…). Nothing is added here; the page shows it first.
export async function GET(req: Request) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const householdId = session.user.householdId;

  const params = new URL(req.url).searchParams;
  const recipeId = params.get("recipeId");
  const start = params.get("start") ?? "";
  const end = params.get("end") ?? "";

  let recipes: ChecklistRecipe[];
  if (recipeId) {
    const scale = Number(params.get("scale") ?? 1);
    const recipe = await db.recipe.findFirst({
      where: { id: recipeId, householdId },
      select: { title: true, ingredientsJson: true },
    });
    if (!recipe) return NextResponse.json({ error: "Recipe not found." }, { status: 404 });
    recipes = [
      { title: recipe.title, scale: scale > 0 && scale <= 20 ? scale : 1, ingredients: JSON.parse(recipe.ingredientsJson) },
    ];
  } else if (DAY.test(start) && DAY.test(end)) {
    const entries = await db.mealPlanEntry.findMany({
      where: { householdId, date: { gte: new Date(`${start}T00:00:00.000Z`), lte: new Date(`${end}T23:59:59.999Z`) } },
      orderBy: { date: "asc" },
      select: { scale: true, recipe: { select: { title: true, ingredientsJson: true } } },
    });
    recipes = entries.map((e) => ({
      title: e.recipe.title,
      scale: e.scale,
      ingredients: JSON.parse(e.recipe.ingredientsJson),
    }));
  } else {
    return NextResponse.json({ error: "Pick a recipe or a week." }, { status: 400 });
  }

  const [listed, pantry] = await Promise.all([
    db.groceryItem.findMany({ where: { householdId, checked: false }, select: { name: true } }),
    db.pantryItem.findMany({ where: { householdId }, select: { name: true } }),
  ]);
  const items = buildChecklist(recipes, { onList: listed.map((i) => i.name), pantry: pantry.map((i) => i.name) });
  return NextResponse.json({ items });
}

const addSchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        quantity: z.string().trim().max(60).nullable().optional(),
      })
    )
    .min(1)
    .max(200),
});

// Adds the ticked items to the family list.
export async function POST(req: Request) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const parsed = addSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Nothing to add." }, { status: 400 });

  // One at a time, so two lines for the same product are combined instead of doubled.
  for (const { name, quantity } of parsed.data.items) {
    await addGroceryItem(session.user.householdId, { name, quantity, skipAlert: true });
  }
  return NextResponse.json({ added: parsed.data.items.length }, { status: 201 });
}
