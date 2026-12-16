"use client";

import { useEffect, useRef, useState } from "react";
import type { OriginalMatch } from "@/lib/find-original";

const KIND_LABEL: Record<OriginalMatch["kind"], string> = {
  link: "Linked in the caption",
  creator: "Looks like the creator's own recipe",
  similar: "Similar recipe by someone else",
};

/**
 * Shown when a caption has no recipe in it, or only the ingredients: looks for the
 * written version on the web. Nothing is imported until the person picks a match.
 */
export function FindOriginal({ caption, creator: knownCreator, hasRecipe, onPick }: {
  caption: string;
  creator: string;
  /** The caption did have ingredients, so this is only an offer. */
  hasRecipe: boolean;
  onPick: (match: OriginalMatch) => void;
}) {
  const [creator, setCreator] = useState(knownCreator);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matches, setMatches] = useState<OriginalMatch[] | null>(null);
  const started = useRef(false);

  async function search() {
    setSearching(true);
    setError(null);
    setMatches(null);
    try {
      const res = await fetch("/api/recipes/find-original", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caption, creator: creator.trim().slice(0, 100) || null }),
      });
      const json = await res.json();
      if (!res.ok) setError(json.error ?? "Couldn't search just now. Try again.");
      else setMatches(json.matches);
    } catch {
      setError("Couldn't search just now. Check your connection and try again.");
    } finally {
      setSearching(false);
    }
  }

  // With the creator known and no recipe in hand, there is nothing to ask first.
  useEffect(() => {
    if (started.current || hasRecipe || !knownCreator) return;
    started.current = true;
    search();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-3 rounded-2xl bg-mustard-50 p-4 text-sm text-ink">
      <p className="font-medium">
        {hasRecipe ? "This caption has no steps." : "The recipe isn't in this caption."}{" "}
        {!searching && !matches && "The creator may have written it out on their website."}
      </p>

      {searching ? (
        <p role="status" className="flex items-center gap-3 text-ink-light">
          <span className="inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-linen-300 border-t-forest" />
          Looking for the original recipe… this can take up to a minute.
        </p>
      ) : (
        <>
          {matches && matches.length > 0 && (
            <ul className="space-y-2">
              {matches.map((m) => (
                <li key={m.url} className="rounded-xl bg-white p-3">
                  <p className="text-xs text-ink-light">{KIND_LABEL[m.kind]}</p>
                  <p className="font-semibold">{m.title}</p>
                  <p className="text-xs text-ink-light">
                    {m.site}
                    {m.recipe
                      ? ` · ${m.recipe.ingredients.length} ingredients, ${m.recipe.instructions.length} steps`
                      : " · you'll need to paste it in"}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <button type="button" onClick={() => onPick(m)} className="btn-secondary">Use this recipe</button>
                    <a href={m.url} target="_blank" rel="noopener noreferrer" className="py-1 font-semibold text-brand-ink">View page ↗</a>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {matches && matches.length === 0 && (
            <p className="text-ink-light">
              Couldn&apos;t find a written version. Adding the creator&apos;s name can help. If it&apos;s only in the video, you can type it in.
            </p>
          )}
          {error && <p className="text-danger">{error}</p>}
          <div>
            <label className="label" htmlFor="creator">Who posted it?</label>
            <input
              id="creator"
              className="input"
              placeholder="Their name or @handle"
              autoCapitalize="none"
              autoCorrect="off"
              value={creator}
              onChange={(e) => setCreator(e.target.value)}
              onKeyDown={(e) => {
                // This sits inside other forms; Enter should search, not submit those.
                if (e.key === "Enter") { e.preventDefault(); search(); }
              }}
            />
          </div>
          <button type="button" onClick={search} className={matches || hasRecipe ? "btn-secondary" : "btn-primary"}>
            {matches ? "Search again" : "Find the original recipe"}
          </button>
        </>
      )}
    </div>
  );
}
