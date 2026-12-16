import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isDemoOrTemplate } from "@/lib/demo";
import { requireSession } from "@/lib/require-session";

// One recipe's own share link. POST makes it (or returns the one that exists); DELETE turns it off.
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const { householdId } = session.user;
  // Anyone can use the demo, so it must not be a way to publish pages on this site.
  if (isDemoOrTemplate(householdId)) {
    return NextResponse.json({ error: "Sharing is turned off in the demo. It works in your own recipe box." }, { status: 403 });
  }

  // Only fills an empty token, so two people sharing at once end up with the same link.
  await db.recipe.updateMany({ where: { id: params.id, householdId, shareToken: null }, data: { shareToken: randomUUID() } });
  const recipe = await db.recipe.findFirst({ where: { id: params.id, householdId }, select: { shareToken: true } });
  if (!recipe?.shareToken) return NextResponse.json({ error: "Recipe not found." }, { status: 404 });
  return NextResponse.json({ token: recipe.shareToken });
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { count } = await db.recipe.updateMany({
    where: { id: params.id, householdId: session.user.householdId },
    data: { shareToken: null },
  });
  if (count === 0) return NextResponse.json({ error: "Recipe not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
