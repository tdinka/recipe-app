"use client";

import { shrinkPhoto } from "@/lib/shrink-photo";
import { PhotoCropper } from "@/components/PhotoCropper";
import { cropImage } from "@/lib/crop";
import { uploadPhoto } from "@/lib/upload-photo";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { UnsplashPhoto } from "@/lib/unsplash";

export interface SelectedPhoto {
  url: string;
  // Only Unsplash photos carry a credit; an uploaded photo has none.
  attributionName: string | null;
  attributionUrl: string | null;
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

  // The photo picked from the phone or computer, while it's being cropped.
  const [picked, setPicked] = useState<{ src: string } | null>(null);
  const [opening, setOpening] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (picked) URL.revokeObjectURL(picked.src); }, [picked]);

  async function handleFile(file: File | undefined) {
    if (!file || opening) return;
    setOpening(true);
    setError(null);
    try {
      // Kept larger than the saved photo, so zooming in stays sharp.
      setPicked({ src: URL.createObjectURL(await shrinkPhoto(file, 3000)) });
    } catch {
      setError("That file couldn't be read as a photo. Try a different one.");
    } finally {
      setOpening(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function upload(photo: Blob): Promise<string | null> {
    const saved = await uploadPhoto(photo);
    if ("error" in saved) return saved.error;
    setPicked(null);
    onSelect({ url: saved.url, attributionName: null, attributionUrl: null });
    return null;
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
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
      <button
        type="button"
        onClick={() => fileInput.current?.click()}
        disabled={opening}
        className="btn-secondary mt-2 w-full"
      >
        {opening ? "Opening…" : "Upload your own photo"}
      </button>
      {picked && (
        <PhotoCropper
          src={picked.src}
          title="Crop your photo"
          saveLabel="Use photo"
          savingLabel="Uploading…"
          onClose={() => setPicked(null)}
          onSave={async (img, crop) => upload(await cropImage(img, crop))}
        />
      )}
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
