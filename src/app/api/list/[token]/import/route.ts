import { NextResponse } from "next/server";
import { demoAiBlocked } from "@/lib/demo";
import { z } from "zod";
import { db } from "@/lib/db";
import { householdFromToken } from "@/lib/list-auth";
import { parseStores } from "@/lib/grocery";
import { extractGroceryItems, GroceryImportError, type ImportImage, type KnownItem } from "@/lib/grocery-import";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_TEXT = 6000;
const MAX_IMAGES = 4;
// About 6MB of base64 per screenshot; the page shrinks them well below this before sending.
const MAX_BASE64_LENGTH = 6 * 1024 * 1024;
const DATA_URL_PATTERN = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/;

const schema = z.object({
  text: z.string().max(MAX_TEXT).optional(),
  images: z.array(z.string()).max(MAX_IMAGES).optional(),
});

// Reads a pasted message or screenshots and returns the items it found.
// Nothing is added to the list here; the page shows them for review first.
export async function POST(req: Request, { params }: { params: { token: string } }) {
  const household = await householdFromToken(params.token);
  if (!household) return NextResponse.json({ error: "List not found." }, { status: 404 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "That's too much to read at once. Try a shorter message or fewer screenshots." }, { status: 400 });
  }
  const text = parsed.data.text?.trim() ?? "";

  const images: ImportImage[] = [];
  for (const dataUrl of parsed.data.images ?? []) {
    const match = dataUrl.match(DATA_URL_PATTERN);
    if (!match) return NextResponse.json({ error: "Please use a PNG or JPEG screenshot." }, { status: 400 });
    if (match[2].length > MAX_BASE64_LENGTH) {
      return NextResponse.json({ error: "That screenshot is too large. Try cropping it." }, { status: 413 });
    }
    images.push({ mediaType: match[1], data: match[2] });
  }
  if (!text && images.length === 0) {
    return NextResponse.json({ error: "Paste a message or choose a screenshot first." }, { status: 400 });
  }

  // What the family has bought before (plus what's on the list now), so names,
  // stores and sections match their history.
  const [past, current] = await Promise.all([
    db.archivedGroceryItem.findMany({
      where: { householdId: household.id },
      orderBy: { timesBought: "desc" },
      take: 150,
      select: { name: true, store: true, section: true },
    }),
    db.groceryItem.findMany({
      where: { householdId: household.id, checked: false },
      select: { name: true, store: true, section: true },
    }),
  ]);
  const seen = new Set<string>();
  const known: KnownItem[] = [...past, ...current].filter((k) => {
    const key = k.name.trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const demoLimit = demoAiBlocked(household.id, "grocery-import");
  if (demoLimit) return NextResponse.json({ error: demoLimit }, { status: 429 });

  try {
    const items = await extractGroceryItems({ text, images, known, stores: parseStores(household.storesJson) });
    return NextResponse.json({ items });
  } catch (err) {
    if (err instanceof GroceryImportError) return NextResponse.json({ error: err.message }, { status: 422 });
    console.error(err);
    return NextResponse.json({ error: "Something went wrong reading that. Try again." }, { status: 500 });
  }
}
