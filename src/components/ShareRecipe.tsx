"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";

// The sheet behind "Share recipe": a link to this one recipe, nothing else in the box.
export function ShareRecipe({ recipeId, title, onClose }: { recipeId: string; title: string; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [stopping, setStopping] = useState(false);
  const canShare = typeof navigator !== "undefined" && !!navigator.share;

  useEffect(() => {
    let current = true;
    fetch(`/api/recipes/${recipeId}/share`, { method: "POST" })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!current) return;
        if (res.ok && json?.token) setUrl(`${window.location.origin}/share/recipe/${json.token}`);
        else setError(json?.error ?? "Couldn't make a link. Try again.");
      })
      .catch(() => current && setError("Couldn't make a link. Check your connection and try again."));
    return () => {
      current = false;
    };
  }, [recipeId]);

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy it. Press and hold the link to copy it yourself.");
    }
  }

  async function stop() {
    if (!confirm("Stop sharing this recipe? Links you've already sent will stop working.")) return;
    setStopping(true);
    const res = await fetch(`/api/recipes/${recipeId}/share`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) onClose();
    else {
      setError("Couldn't turn the link off. Try again.");
      setStopping(false);
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Share recipe">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl text-ink">Share recipe</h2>
          <button type="button" onClick={onClose} className="py-1 text-sm font-medium text-ink-light">Done</button>
        </div>
        <p className="mt-2 text-sm text-ink-light">
          Anyone with this link can see this recipe without signing in. Your notes and your other recipes stay private.
        </p>
        {error && <p className="mt-3 text-sm text-danger" role="alert">{error}</p>}
        {!url && !error && <p className="mt-4 text-sm text-ink-light">Making a link…</p>}
        {url && (
          <>
            <input readOnly value={url} aria-label="Link to this recipe" className="input mt-4 text-sm" onFocus={(e) => e.target.select()} />
            <div className="mt-3 flex gap-2">
              {canShare && (
                <button type="button" onClick={() => navigator.share({ title, url }).catch(() => {})} className="btn-primary flex-1">
                  <Icon name="share" size={18} /> Send
                </button>
              )}
              <button type="button" onClick={copy} className={`${canShare ? "btn-secondary" : "btn-primary"} flex-1`}>
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>
            <button type="button" onClick={stop} disabled={stopping} className="mt-3 self-center py-2 text-sm text-danger disabled:opacity-60">
              Stop sharing
            </button>
          </>
        )}
      </div>
    </div>
  );
}
