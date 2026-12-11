import { createHash } from "crypto";
import { db } from "@/lib/db";

// Instagram's picture addresses are signed and stop working after a few days,
// so a recipe saved with one would lose its photo. For those we keep our own
// copy, and the image proxy serves the copy in place of the dead link.

const MAX_BYTES = 5 * 1024 * 1024;

/** True for picture addresses that expire (Instagram's image servers). */
export function isExpiringImageUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    return u.protocol === "https:" && (host.endsWith(".cdninstagram.com") || host.endsWith(".fbcdn.net"));
  } catch {
    return false;
  }
}

function keyFor(url: string) {
  return createHash("sha256").update(url).digest("hex");
}

/** Saves a copy of the picture if it is one that expires. Never throws. */
export async function keepImageCopy(url: string | null | undefined): Promise<void> {
  if (!isExpiringImageUrl(url)) return;
  try {
    const id = keyFor(url);
    if (await db.storedImage.findUnique({ where: { id }, select: { id: true } })) return;
    const res = await fetch(url, {
      redirect: "error",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; RecipeBox/1.0)" },
      signal: AbortSignal.timeout(10000),
    });
    const contentType = res.headers.get("content-type") ?? "";
    if (!res.ok || !contentType.startsWith("image/")) return;
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length === 0 || data.length > MAX_BYTES) return;
    await db.storedImage.upsert({ where: { id }, update: {}, create: { id, contentType, data } });
  } catch {
    // The recipe still saves; it just keeps the original link.
  }
}

export async function loadImageCopy(url: string) {
  if (!isExpiringImageUrl(url)) return null;
  return db.storedImage.findUnique({ where: { id: keyFor(url) } });
}

/** Removes the copy once no recipe uses that picture any more. Never throws. */
export async function dropImageCopyIfUnused(url: string | null | undefined): Promise<void> {
  if (!isExpiringImageUrl(url)) return;
  try {
    if ((await db.recipe.count({ where: { imageUrl: url } })) > 0) return;
    await db.storedImage.deleteMany({ where: { id: keyFor(url) } });
  } catch {
    // Leaving a small unused copy behind is harmless.
  }
}
