import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/require-session";
import { isDemoHousehold } from "@/lib/demo";
import { isUploadedImageUrl } from "@/lib/stored-image";

// The cooking log ("We made it"): each time the household cooked this recipe.

const cookSchema = z.object({
  cookedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().max(1000).nullable().optional(),
  photoUrl: z.string().nullable().optional(),
});

function shape(c: { id: string; cookedOn: string; note: string | null; photoUrl: string | null }) {
  return { id: c.id, cookedOn: c.cookedOn, note: c.note, photoUrl: c.photoUrl };
}

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const cooks = await db.cookLog.findMany({
    where: { recipeId: params.id, householdId: session.user.householdId },
    orderBy: [{ cookedOn: "desc" }, { createdAt: "desc" }],
  });
  return NextResponse.json({ cooks: cooks.map(shape) });
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const householdId = session.user.householdId;

  const parsed = cookSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "That couldn't be saved. Check the date and try again." }, { status: 400 });
  const { cookedOn } = parsed.data;

  // A real day, and not one that hasn't happened yet (a day's leeway for time zones).
  const day = new Date(`${cookedOn}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== cookedOn) {
    return NextResponse.json({ error: "That date doesn't exist." }, { status: 400 });
  }
  if (day.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
    return NextResponse.json({ error: "That day hasn't happened yet." }, { status: 400 });
  }

  const photoUrl = parsed.data.photoUrl || null;
  if (photoUrl && (!isUploadedImageUrl(photoUrl) || isDemoHousehold(householdId))) {
    return NextResponse.json({ error: "That photo can't be used here." }, { status: 400 });
  }

  const recipe = await db.recipe.findFirst({ where: { id: params.id, householdId }, select: { id: true } });
  if (!recipe) return NextResponse.json({ error: "Recipe not found." }, { status: 404 });

  const cook = await db.cookLog.create({
    data: { recipeId: recipe.id, householdId, cookedOn, note: parsed.data.note?.trim() || null, photoUrl },
  });
  // Cooking it is what "tested" means, so the "AI-generated, untested" label comes off.
  await db.recipe.updateMany({ where: { id: recipe.id, aiGenerated: true }, data: { aiGenerated: false } });

  return NextResponse.json({ cook: shape(cook) });
}
