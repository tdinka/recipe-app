"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { videoFrom } from "@/lib/video";

// "Watch the video" on a recipe that came from one. The player is only loaded once it's
// asked for, so opening a recipe doesn't contact YouTube or have Instagram follow along.
export function RecipeVideo({ recipeId, sourceUrl }: { recipeId: string; sourceUrl: string | null }) {
  const video = videoFrom(sourceUrl);
  const isInstagram = video?.site === "Instagram";
  // Instagram lets only some videos play elsewhere; until the server says so, link to it.
  const [plays, setPlays] = useState(!isInstagram && !!video?.embedUrl);
  const [open, setOpen] = useState(false);
  const [height, setHeight] = useState(700);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!isInstagram) return;
    let current = true;
    fetch(`/api/recipes/${recipeId}/video`)
      .then((r) => (r.ok ? r.json() : null))
      .then((v) => current && v?.plays && setPlays(true))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [recipeId, isInstagram]);

  // Instagram's player says how tall it is.
  useEffect(() => {
    if (!open || !isInstagram) return;
    function onMessage(e: MessageEvent) {
      if (e.origin !== "https://www.instagram.com" || e.source !== frame.current?.contentWindow) return;
      try {
        const message = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        const told = message?.type === "MEASURE" ? Number(message.details?.height) : 0;
        if (told > 200 && told < 1500) setHeight(told);
      } catch {
        // Some other message; not for us.
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [open, isInstagram]);

  if (!video || !sourceUrl) return null;

  if (!plays || !video.embedUrl) {
    return (
      <a href={sourceUrl} target="_blank" rel="noreferrer" className="btn-secondary mt-5 w-full">
        <Icon name="play" size={18} /> Watch on {video.site}
      </a>
    );
  }

  return (
    <div className="mt-5">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="btn-secondary w-full">
        <Icon name="play" size={18} /> {open ? "Hide the video" : "Watch the video"}
      </button>
      {open && (
        <div className={`mx-auto mt-3 ${isInstagram ? "max-w-[400px]" : video.tall ? "max-w-[325px]" : ""}`}>
          <iframe
            ref={frame}
            src={video.embedUrl}
            title={`Video on ${video.site}`}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            style={isInstagram ? { height } : undefined}
            className={`w-full rounded-xl border-0 bg-linen-200 ${isInstagram ? "" : video.tall ? "aspect-[9/16]" : "aspect-video"}`}
          />
          <a href={sourceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-[40px] items-center text-sm text-ink-light underline">
            Not playing? Open it on {video.site}
          </a>
        </div>
      )}
    </div>
  );
}
