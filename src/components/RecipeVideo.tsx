"use client";

import { useState } from "react";
import { Icon } from "@/components/Icon";
import { originalSite, videoFrom } from "@/lib/video";

// The video a recipe came from: YouTube plays right here, Instagram and TikTok open their own
// app or site. The player is only loaded once it's asked for.
// With `original`, a recipe from an ordinary web page gets a button back to that page instead
// (shared pages use this; the signed-in recipe page has "View original" in its menu).
export function RecipeVideo({ sourceUrl, original = false }: { sourceUrl: string | null; original?: boolean }) {
  const video = videoFrom(sourceUrl);
  const [open, setOpen] = useState(false);

  if (!sourceUrl) return null;

  if (!video) {
    const site = original ? originalSite(sourceUrl) : null;
    if (!site) return null;
    return (
      <a href={sourceUrl} target="_blank" rel="noreferrer" className="btn-secondary mt-5 w-full">
        <Icon name="external" size={18} className="shrink-0" />
        <span className="min-w-0 truncate">View the original on {site}</span>
      </a>
    );
  }

  if (!video.embedUrl) {
    return (
      <a href={sourceUrl} target="_blank" rel="noreferrer" className="btn-secondary mt-5 w-full">
        <Icon name={video.site === "Instagram" ? "instagram" : video.site === "TikTok" ? "tiktok" : "play"} size={18} /> Watch on {video.site}
      </a>
    );
  }

  return (
    <div className="mt-5">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="btn-secondary w-full">
        <Icon name="play" size={18} /> {open ? "Hide the video" : "Watch the video"}
      </button>
      {open && (
        <div className={`mx-auto mt-3 ${video.tall ? "max-w-[325px]" : ""}`}>
          <iframe
            src={video.embedUrl}
            title={`Video on ${video.site}`}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className={`w-full rounded-xl border-0 bg-linen-200 ${video.tall ? "aspect-[9/16]" : "aspect-video"}`}
          />
          <a href={sourceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-[40px] items-center text-sm text-ink-light underline">
            Not playing? Open it on {video.site}
          </a>
        </div>
      )}
    </div>
  );
}
