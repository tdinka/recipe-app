import { NextResponse } from "next/server";
import { requireSession } from "@/lib/require-session";
import { isDemoHousehold } from "@/lib/demo";
import { saveUploadedImage } from "@/lib/stored-image";

// Takes one photo (already shrunk by the browser) and keeps it for a recipe.
export async function POST(req: Request) {
  const session = await requireSession();
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  // The demo is open to anyone, so it must not accept files from strangers.
  if (isDemoHousehold(session.user.householdId)) {
    return NextResponse.json({ error: "Uploading photos is turned off in the demo." }, { status: 403 });
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") {
    return NextResponse.json({ error: "No photo was sent." }, { status: 400 });
  }
  if (file.size > 5 * 1024 * 1024) {
    return NextResponse.json({ error: "That photo is too large. Try a smaller one." }, { status: 413 });
  }

  const result = await saveUploadedImage(Buffer.from(await file.arrayBuffer()));
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ url: result.url });
}
