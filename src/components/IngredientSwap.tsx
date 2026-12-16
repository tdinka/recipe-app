"use client";

import { useEffect, useRef, useState } from "react";
import type { ActiveSwap, SwapPart, SwapSuggestions } from "@/lib/recipe-swaps";

// The sheet that opens from "I'm out" on an ingredient: asks Claude what to use
// instead, and hands the cook's pick back to the recipe page.
export function IngredientSwap({
  recipeId,
  index,
  ingredient,
  alsoOut,
  formatPart,
  onPick,
  onClose,
}: {
  recipeId: string;
  index: number;
  ingredient: { raw: string; item: string; text: string };
  alsoOut: string[];
  /** Turns one replacement part into display text, at the scale the cook has chosen. */
  formatPart: (part: SwapPart) => string;
  onPick: (swap: ActiveSwap) => void;
  onClose: () => void;
}) {
  const [suggestions, setSuggestions] = useState<SwapSuggestions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requested = useRef(false);

  async function load() {
    setError(null);
    setSuggestions(null);
    try {
      const res = await fetch(`/api/recipes/${recipeId}/substitute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ index, alsoOut }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "");
      setSuggestions(json);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Couldn't find a swap. Try again.");
    }
  }

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pick = (parts: SwapPart[], how: string) =>
    onPick({ originalRaw: ingredient.raw, originalItem: ingredient.item, parts, how, steps: suggestions?.steps ?? [] });

  const nothingWorks = suggestions && suggestions.options.length === 0 && !suggestions.leaveOutNote;

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={`Out of ${ingredient.item}`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 ruled">
          <div className="min-w-0">
            <h2 className="font-display text-2xl text-ink">Out of {ingredient.item}?</h2>
            <p className="mt-1 text-sm text-ink-light">The recipe calls for {ingredient.text}. Pick what you'll use instead, just for this time.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-linen-200 text-ink-light hover:text-ink">
            ✕
          </button>
        </div>

        <div className="mt-4 min-h-[7rem] flex-1 overflow-y-auto">
          {!suggestions && !error && <p className="py-8 text-center text-sm text-ink-light">Finding what works in this recipe…</p>}

          {error && (
            <div className="py-6 text-center">
              <p className="text-sm text-danger">{error}</p>
              <button type="button" onClick={load} className="btn-secondary mt-3">Try again</button>
            </div>
          )}

          {nothingWorks && (
            <p className="rounded-2xl bg-mustard-50 px-4 py-3 text-sm text-ink">
              Nothing swaps in well for {ingredient.item} in this recipe, and it won't work without it. It's worth a trip to the store.
            </p>
          )}

          {suggestions && (
            <ul className="space-y-2">
              {suggestions.options.map((option, i) => (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => pick(option.parts, option.how)}
                    className="w-full rounded-2xl border border-linen-300 bg-white px-4 py-3 text-left transition-colors hover:border-ink"
                  >
                    <span className="block font-semibold text-ink">{option.parts.map(formatPart).join(" + ")}</span>
                    <span className="mt-1 block text-sm text-ink-light">{option.how}</span>
                    {option.onHand && <span className="mt-2 inline-block rounded-lg bg-forest-50 px-2.5 py-0.5 text-xs font-semibold text-forest">You have this</span>}
                  </button>
                </li>
              ))}
              {suggestions.leaveOutNote && (
                <li>
                  <button
                    type="button"
                    onClick={() => pick([], suggestions.leaveOutNote ?? "")}
                    className="w-full rounded-2xl border border-dashed border-linen-400 px-4 py-3 text-left transition-colors hover:border-ink"
                  >
                    <span className="block font-semibold text-ink">Leave it out</span>
                    <span className="mt-1 block text-sm text-ink-light">{suggestions.leaveOutNote}</span>
                  </button>
                </li>
              )}
            </ul>
          )}
        </div>

        <p className="mt-4 text-xs text-ink-light">Suggested by Claude for this recipe. Your saved recipe isn't changed.</p>
      </div>
    </div>
  );
}
