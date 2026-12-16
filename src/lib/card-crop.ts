import sharp from "sharp";
import { PHOTO_RATIO } from "@/lib/crop";

// Share links and their previews only show the part of a photo that the recipe's card shows:
// its middle, in the card's shape. The rest may be something nobody meant to send, like the
// clock and buttons in a screenshot. Returns null if the picture can't be read.
export async function cardCrop(data: Buffer): Promise<Buffer | null> {
  try {
    // Turn the photo upright first, so width and height mean what people see.
    const upright = await sharp(data).rotate().toBuffer({ resolveWithObject: true });
    const { width, height } = upright.info;
    const w = Math.max(1, Math.round(Math.min(width, height * PHOTO_RATIO, 1200)));
    return await sharp(upright.data)
      .resize(w, Math.max(1, Math.round(w / PHOTO_RATIO)), { fit: "cover", position: "centre" })
      .flatten({ background: "#fff" })
      .jpeg({ quality: 84 })
      .toBuffer();
  } catch {
    return null;
  }
}
