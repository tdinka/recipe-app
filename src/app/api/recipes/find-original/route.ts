import { NextResponse } from "next/server";
import { z } from "zod";
import { demoAiBlocked } from "@/lib/demo";
import { matchesFromCaptionLinks, searchForOriginal } from "@/lib/find-original";
import { RecipeIdeasError } from "@/lib/recipe-ideas";
import { requireSession } from "@/lib/require-session";

export const dynamic = "force-dynamic";
// Includes a web search and reading up to three pages.
export const maxDuration = 180;

const schema = z.object({
  caption: z.string().trim().min(1),
  creator: z.string().trim().max(100).nullable().optional(),
});

export async function POST(req: Request) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "There's no caption to search from." }, { status: 400 });
  const caption = parsed.data.caption.slice(0, 5000);

  try {
    const linked = await matchesFromCaptionLinks(caption);
    if (linked.length > 0) return NextResponse.json({ matches: linked });

    const limit = demoAiBlocked(session.user.householdId, "find-original");
    if (limit) return NextResponse.json({ error: limit }, { status: 429 });
    return NextResponse.json({ matches: await searchForOriginal(caption, parsed.data.creator || null) });
  } catch (err) {
    if (err instanceof RecipeIdeasError) return NextResponse.json({ error: err.message }, { status: 422 });
    console.error(err);
    return NextResponse.json({ error: "Something went wrong while searching. Try again." }, { status: 500 });
  }
}
