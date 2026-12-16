"use client";

import { PhotoCropper } from "@/components/PhotoCropper";
import { cropImage, cropUnsplashUrl, isUnsplashUrl, uncroppedUnsplash, WHOLE } from "@/lib/crop";
import { proxiedImageUrl } from "@/lib/image-proxy";
import { uploadPhoto } from "@/lib/upload-photo";

// "Edit photo": crop the photo a recipe already has, swap it for another, or remove it.
export function PhotoEditor({
  imageUrl,
  onCropped,
  onChoose,
  onRemove,
  onClose,
}: {
  imageUrl: string;
  /** The photo's new address. Its credit, if any, stays. Returns a message if it couldn't be saved. */
  onCropped: (url: string) => Promise<string | null>;
  onChoose: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const unsplash = isUnsplashUrl(imageUrl);
  const whole = unsplash ? uncroppedUnsplash(imageUrl) : { url: imageUrl, crop: WHOLE };

  return (
    <PhotoCropper
      src={proxiedImageUrl(whole.url)}
      initial={whole.crop}
      title="Edit photo"
      saveLabel="Save crop"
      savingLabel="Saving…"
      needsChange
      hint={unsplash ? undefined : "Once saved, the part outside the frame is gone."}
      onClose={onClose}
      onSave={async (img, crop) => {
        if (unsplash) return onCropped(cropUnsplashUrl(imageUrl, crop));
        const saved = await uploadPhoto(await cropImage(img, crop));
        return "error" in saved ? saved.error : onCropped(saved.url);
      }}
    >
      {(busy) => (
        <>
          <button type="button" onClick={onChoose} disabled={busy} className="btn-secondary mt-2 w-full shrink-0">
            Choose a different photo
          </button>
          <button type="button" onClick={onRemove} disabled={busy} className="mt-1 shrink-0 self-center px-3 py-2.5 text-sm text-danger disabled:opacity-60">
            Remove photo
          </button>
        </>
      )}
    </PhotoCropper>
  );
}
