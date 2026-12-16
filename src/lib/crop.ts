// The shape of a recipe photo on cards and lists.
export const PHOTO_RATIO = 4 / 3;
export const MAX_ZOOM = 4;

/** Which part of a photo to show: its middle (0 to 1 across and down) and how far zoomed in. */
export interface Crop {
  x: number;
  y: number;
  zoom: number;
}

export const WHOLE: Crop = { x: 0.5, y: 0.5, zoom: 1 };

/** The frame's size as a share of the photo (1 = the photo's whole width or height). */
export function frameShare(width: number, height: number, zoom: number) {
  const photoRatio = width / height;
  return {
    w: Math.min(1, PHOTO_RATIO / photoRatio) / zoom,
    h: Math.min(1, photoRatio / PHOTO_RATIO) / zoom,
  };
}

/** Keeps the frame inside the photo. */
export function clampCrop(crop: Crop, width: number, height: number): Crop {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, crop.zoom));
  const { w, h } = frameShare(width, height, zoom);
  const within = (v: number, size: number) => Math.min(1 - size / 2, Math.max(size / 2, v));
  return { zoom, x: within(crop.x, w), y: within(crop.y, h) };
}

/** Cuts the chosen part out of a loaded photo. */
export async function cropImage(img: HTMLImageElement, crop: Crop, maxWidth = 1600): Promise<Blob> {
  const { naturalWidth: W, naturalHeight: H } = img;
  const c = clampCrop(crop, W, H);
  const share = frameShare(W, H, c.zoom);
  const w = share.w * W;
  const h = share.h * H;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(Math.min(maxWidth, w)));
  canvas.height = Math.max(1, Math.round(canvas.width / PHOTO_RATIO));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("unreadable");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, c.x * W - w / 2, c.y * H - h / 2, w, h, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  if (!blob) throw new Error("unreadable");
  return blob;
}

// Unsplash asks apps to show its photos from its own address, and crops them itself when the
// address says how. So those crops are only a change of address: nothing is copied, the credit
// stays, and the whole photo can always be brought back.
export function isUnsplashUrl(url: string): boolean {
  try {
    return ["images.unsplash.com", "plus.unsplash.com"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function cropUnsplashUrl(url: string, crop: Crop): string {
  const u = new URL(uncroppedUnsplash(url).url);
  const p = u.searchParams;
  p.set("fit", "crop");
  p.set("crop", "focalpoint");
  p.set("w", "1080");
  p.set("h", String(1080 / PHOTO_RATIO));
  p.set("fp-x", crop.x.toFixed(4));
  p.set("fp-y", crop.y.toFixed(4));
  p.set("fp-z", crop.zoom.toFixed(3));
  return u.toString();
}

/** The whole photo behind a cropped Unsplash address, and the crop it had. */
export function uncroppedUnsplash(url: string): { url: string; crop: Crop } {
  const u = new URL(url);
  const p = u.searchParams;
  if (!p.has("fp-z")) return { url, crop: WHOLE };
  const crop = { x: Number(p.get("fp-x")), y: Number(p.get("fp-y")), zoom: Number(p.get("fp-z")) };
  for (const key of ["fp-x", "fp-y", "fp-z", "h", "crop"]) p.delete(key);
  p.set("fit", "max");
  return { url: u.toString(), crop };
}
