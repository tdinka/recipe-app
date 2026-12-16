import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/require-session";
import { safeFetch } from "@/lib/safe-fetch";
import { videoFrom } from "@/lib/video";

// Whether an Instagram video can be played outside Instagram. Many can't: the player then
// shows only a cover, or "the link may be broken". Those get a link to Instagram instead.
const known = new Map<string, { plays: boolean; until: number }>();

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const recipe = await db.recipe.findFirst({
    where: { id: params.id, householdId: session.user.householdId },
    select: { sourceUrl: true },
  });
  const video = videoFrom(recipe?.sourceUrl ?? null);
  if (!video?.embedUrl) return NextResponse.json({ plays: false });
  if (video.site !== "Instagram") return NextResponse.json({ plays: true });

  const saved = known.get(video.embedUrl);
  if (saved && saved.until > Date.now()) return NextResponse.json({ plays: saved.plays });

  let plays = false;
  let answered = false;
  try {
    const res = await safeFetch(new URL(video.embedUrl), {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      // The player's page only names a video file when it is allowed to play it.
      plays = /video_url\\*":\\*"http/.test(await res.text());
      answered = true;
    }
  } catch {
    // No answer from Instagram: the plain link is always safe.
  }
  if (known.size > 2000) known.clear();
  known.set(video.embedUrl, { plays, until: Date.now() + (answered ? 6 * 60 : 10) * 60 * 1000 });
  return NextResponse.json({ plays });
}
