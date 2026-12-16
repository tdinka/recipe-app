"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import type { UnsplashPhoto } from "@/lib/unsplash";

export interface SelectedPhoto {
  url: string;
  // Only Unsplash photos carry a credit; an uploaded photo has none.
  attributionName: string | null;
  attributionUrl: string | null;
}

// Phone photos are huge. Shrink to a sensible size in the browser before
// sending, which also turns iPhone HEIC photos into ordinary JPEGs.
async function shrinkPhoto(file: File): Promise<Blob> {
  const src = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("unreadable"));
      el.src = src;
    });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("unreadable");
    // A white backdrop, so see-through PNGs don't turn black as JPEGs.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) throw new Error("unreadable");
    return blob;
  } finally {
    URL.revokeObjectURL(src);
  }
}

export function PhotoPicker({
  initialQuery,
  onSelect,
  onClose,
}: {
  initialQuery: string;
  onSelect: (photo: SelectedPhoto) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<UnsplashPhoto[] | null>(null);

  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function handleUpload(file: File | undefined) {
    if (!file || uploading) return;
    setUploading(true);
    setError(null);
    try {
      let photo: Blob;
      try {
        photo = await shrinkPhoto(file);
      } catch {
        setError("That file couldn't be read as a photo. Try a different one.");
        return;
      }
      const body = new FormData();
      body.append("file", photo, "photo.jpg");
      const res = await fetch("/api/images/upload", { method: "POST", body });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.url) {
        setError(json.error ?? "Couldn't upload that photo. Try again.");
        return;
      }
      onSelect({ url: json.url, attributionName: null, attributionUrl: null });
    } catch {
      setError("Couldn't upload that photo. Try again.");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  // Not a <form>: this picker sits inside the recipe form, and a form inside a
  // form makes Search save the whole recipe instead of searching.
  async function handleSearch() {
    if (!query.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/images/unsplash-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Couldn't search for photos.");
        return;
      }
      setResults(json.results ?? []);
    } catch {
      setError("Couldn't search for photos. Try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSelect(photo: UnsplashPhoto) {
    // Required by Unsplash's guidelines: ping this when a photo is actually used.
    fetch("/api/images/unsplash-track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ downloadLocation: photo.downloadLocation }),
    }).catch(() => {});

    onSelect({
      url: photo.regularUrl,
      attributionName: photo.photographerName,
      attributionUrl: photo.unsplashPhotoUrl,
    });
  }

  return (
    <div className="card mt-3 p-4">
      <div className="flex items-center justify-between">
        <p className="label">Choose a photo</p>
        <button type="button" onClick={onClose} className="text-xs text-ink-light hover:underline">Close</button>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Upload a photo"
        onChange={(e) => handleUpload(e.target.files?.[0])}
      />
      <button
        type="button"
        onClick={() => fileInput.current?.click()}
        disabled={uploading}
        className="btn-secondary mt-2 w-full"
      >
        {uploading ? "Uploading…" : "Upload your own photo"}
      </button>
      <p className="mt-3 text-xs text-ink-light">Or find one on Unsplash:</p>
      <div className="mt-1 flex gap-2">
        <input
          className="input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g. spaghetti carbonara"
          enterKeyHint="search"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleSearch();
            }
          }}
        />
        <button type="button" onClick={handleSearch} disabled={loading} className="btn-secondary shrink-0">
          {loading ? "Searching…" : "Search"}
        </button>
      </div>

      {error && <p className="mt-2 text-sm text-danger">{error}</p>}

      {results && results.length === 0 && !error && (
        <p className="mt-3 text-sm text-ink-light">No photos found for that search — try a different term.</p>
      )}

      {results && results.length > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {results.map((photo) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => handleSelect(photo)}
              className="group text-left"
            >
              <div className="relative h-24 w-full overflow-hidden rounded-md border border-linen-300">
                <Image
                  src={photo.thumbUrl}
                  alt={`Photo by ${photo.photographerName}`}
                  fill
                  sizes="150px"
                  className="object-cover transition-transform group-hover:scale-105"
                  unoptimized
                />
              </div>
              <p className="mt-1 truncate text-[10px] text-ink-light">by {photo.photographerName}</p>
            </button>
          ))}
        </div>
      )}

      <p className="mt-3 text-[10px] text-ink-light">
        Photos via{" "}
        <a href="https://unsplash.com/?utm_source=family-recipe-box&utm_medium=referral" target="_blank" rel="noreferrer" className="underline">
          Unsplash
        </a>
      </p>
    </div>
  );
}
