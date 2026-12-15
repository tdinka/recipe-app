import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/require-session";
import { exportRecipesHtml } from "@/lib/recipe-export";

export const dynamic = "force-dynamic";

// Every recipe in the signed-in household, as one file to keep.
export async function GET() {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const household = await db.household.findUnique({
    where: { id: session.user.householdId },
    select: {
      name: true,
      recipes: { orderBy: { title: "asc" }, include: { tags: { include: { tag: { select: { name: true } } } } } },
    },
  });
  if (!household) return NextResponse.json({ error: "Household not found." }, { status: 404 });

  const now = new Date();
  const date = now.toLocaleDateString("en-US", { dateStyle: "long", timeZone: "America/Los_Angeles" });
  return new NextResponse(exportRecipesHtml(household.name, household.recipes, date), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `attachment; filename="recipe-box-${now.toISOString().slice(0, 10)}.html"`,
      "Cache-Control": "no-store",
    },
  });
}
