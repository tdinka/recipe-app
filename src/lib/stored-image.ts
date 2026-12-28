import { createHash, randomBytes } from "crypto";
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

// A photo uploaded from the phone or computer has no address on the web, so it
// gets a made-up one on a host that can never exist (".invalid" is reserved).
// The picture itself lives in StoredImage and the image proxy serves it.
const UPLOAD_HOST = "uploads.recipebox.invalid";

export function uploadedImageUrl(token: string) {
  return `https://${UPLOAD_HOST}/${token}.jpg`;
}

function uploadToken(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.hostname !== UPLOAD_HOST) return null;
    return /^\/([a-f0-9]{32})\.jpg$/.exec(u.pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** True for the made-up address of a photo someone uploaded. */
export function isUploadedImageUrl(url: string | null | undefined): url is string {
  return uploadToken(url) !== null;
}

function isKeptHere(url: string | null | undefined): url is string {
  return isExpiringImageUrl(url) || isUploadedImageUrl(url);
}

function keyFor(url: string) {
  const token = uploadToken(url);
  if (token) return `upload-${token}`;
  return createHash("sha256").update(url).digest("hex");
}

const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** What kind of picture these bytes really are, whatever the file claimed. */
function sniffImageType(data: Buffer): string | null {
  if (data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
  if (data.length > 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (data.length > 12 && data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

/** Saves an uploaded photo and returns the address to store on the recipe. */
export async function saveUploadedImage(data: Buffer): Promise<{ url: string } | { error: string }> {
  if (data.length === 0) return { error: "That file is empty." };
  if (data.length > MAX_BYTES) return { error: "That photo is too large. Try a smaller one." };
  const contentType = sniffImageType(data);
  if (!contentType || !UPLOAD_TYPES.includes(contentType)) {
    return { error: "That file isn't a photo this app can use. Try a JPEG or PNG." };
  }
  const token = randomBytes(16).toString("hex");
  await db.storedImage.create({ data: { id: `upload-${token}`, contentType, data } });
  await dropAbandonedUploads();
  return { url: uploadedImageUrl(token) };
}

/** A picture is in use while a recipe shows it or a cooking-log entry has it. */
async function inUse(url: string): Promise<boolean> {
  if ((await db.recipe.count({ where: { imageUrl: url } })) > 0) return true;
  return (await db.cookLog.count({ where: { photoUrl: url } })) > 0;
}

/** Uploads from over a day ago that never ended up on a saved recipe. Never throws. */
async function dropAbandonedUploads(): Promise<void> {
  try {
    const old = await db.storedImage.findMany({
      where: { id: { startsWith: "upload-" }, createdAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
      select: { id: true },
      take: 50,
    });
    for (const { id } of old) {
      const url = uploadedImageUrl(id.slice("upload-".length));
      if (!(await inUse(url))) {
        await db.storedImage.deleteMany({ where: { id } });
      }
    }
  } catch {
    // Leftovers are harmless; the next upload tries again.
  }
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
  if (!isKeptHere(url)) return null;
  return db.storedImage.findUnique({ where: { id: keyFor(url) } });
}

/** Removes the copy once no recipe or cooking-log entry uses that picture any more. Never throws. */
export async function dropImageCopyIfUnused(url: string | null | undefined): Promise<void> {
  if (!isKeptHere(url)) return;
  try {
    if (await inUse(url)) return;
    await db.storedImage.deleteMany({ where: { id: keyFor(url) } });
  } catch {
    // Leaving a small unused copy behind is harmless.
  }
}
