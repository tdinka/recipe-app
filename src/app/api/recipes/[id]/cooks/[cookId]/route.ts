import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/require-session";
import { dropImageCopyIfUnused } from "@/lib/stored-image";

// Removes one entry from a recipe's cooking log, and its photo with it.
export async function DELETE(_req: Request, { params }: { params: { id: string; cookId: string } }) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const cook = await db.cookLog.findFirst({
    where: { id: params.cookId, recipeId: params.id, householdId: session.user.householdId },
  });
  if (!cook) return NextResponse.json({ error: "Not found." }, { status: 404 });

  await db.cookLog.delete({ where: { id: cook.id } });
  await dropImageCopyIfUnused(cook.photoUrl);
  return NextResponse.json({ ok: true });
}
