/** Sends a photo to be kept for a recipe. Returns its address, or a message saying what went wrong. */
export async function uploadPhoto(photo: Blob): Promise<{ url: string } | { error: string }> {
  try {
    const body = new FormData();
    body.append("file", photo, "photo.jpg");
    const res = await fetch("/api/images/upload", { method: "POST", body });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.url) return { url: json.url };
    return { error: json.error ?? "Couldn't save that photo. Try again." };
  } catch {
    return { error: "Couldn't save that photo. Check your connection and try again." };
  }
}
