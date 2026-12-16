import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { db } from "@/lib/db";
import { isUploadedImageUrl, loadImageCopy } from "@/lib/stored-image";
import { safeFetch } from "@/lib/safe-fetch";

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get("url");
  if (!url) {
    return NextResponse.json({ error: "Missing url" }, { status: 400 });
  }

  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return NextResponse.json({ error: "Invalid url" }, { status: 400 });
  }
  if (target.protocol !== "https:" && target.protocol !== "http:") {
    return NextResponse.json({ error: "Invalid protocol" }, { status: 400 });
  }

  // This route is open to signed-out visitors so public share links can show
  // pictures. A signed-out visitor only gets pictures that belong to a recipe
  // with its own share link, or in a household with sharing turned on;
  // anything else needs a sign-in.
  const session = await getServerSession(authOptions);
  if (!session) {
    const shared = await db.recipe.findFirst({
      where: { imageUrl: url, OR: [{ shareToken: { not: null } }, { household: { shareEnabled: true } }] },
      select: { id: true },
    });
    if (!shared) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }
  }

  // Pictures whose original link expires (Instagram) are served from our own copy.
  const copy = await loadImageCopy(url).catch(() => null);
  if (copy) {
    return new NextResponse(new Uint8Array(copy.data), {
      headers: { "Content-Type": copy.contentType, "Cache-Control": "public, max-age=86400" },
    });
  }

  // An uploaded photo only exists as our copy; there is nowhere else to fetch it.
  if (isUploadedImageUrl(url)) {
    return NextResponse.json({ error: "Image not found" }, { status: 404 });
  }

  // safeFetch refuses addresses that aren't on the public internet.
  const res = await safeFetch(target, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; RecipeBox/1.0)" },
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);

  if (!res || !res.ok || !res.body) {
    return NextResponse.json({ error: "Failed to fetch image" }, { status: 502 });
  }

  // Pictures only: this must not hand back web pages or other files.
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.toLowerCase().startsWith("image/")) {
    return NextResponse.json({ error: "Not an image" }, { status: 415 });
  }
  return new NextResponse(res.body, {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=86400",
    },
  });
}
