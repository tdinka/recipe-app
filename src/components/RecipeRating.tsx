"use client";

import { forwardRef, useState } from "react";
import { Icon } from "@/components/Icon";

export type Rating = 1 | -1 | null;

// "How did the family like it?" thumbs up / thumbs down, shown at the end of a recipe.
// highlight is set right after "Done cooking" so the question stands out.
export const RecipeRating = forwardRef<
  HTMLDivElement,
  { recipeId: string; rating: Rating; highlight?: boolean; onChange: (rating: Rating) => void }
>(function RecipeRating({ recipeId, rating, highlight = false, onChange }, ref) {
  const [saving, setSaving] = useState(false);

  async function rate(next: Rating) {
    const previous = rating;
    onChange(next);
    setSaving(true);
    try {
      const res = await fetch(`/api/recipes/${recipeId}/rating`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: next }),
      });
      if (!res.ok) throw new Error("rating failed");
    } catch {
      onChange(previous);
      alert("Couldn't save the rating. Try again.");
    } finally {
      setSaving(false);
    }
  }

  const base = "inline-flex flex-1 items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60 sm:flex-none";
  const off = "border-linen-300 bg-linen-50 text-ink hover:border-ink-light";

  return (
    <div
      ref={ref}
      className={`card mt-6 scroll-mt-24 p-5 transition-shadow ${highlight ? "ring-2 ring-mustard" : ""}`}
    >
      <h2 className="font-display text-lg text-ink">
        {rating === null ? "Cooked it? How did the family like it?" : "Your family's verdict"}
      </h2>
      <p className="mt-1 text-sm text-ink-light">
        {rating === 1 && "A favorite. \"What can I make?\" suggests it first when it fits."}
        {rating === -1 && "Not again. \"What can I make?\" won't suggest it or anything close to it."}
        {rating === null && "Your answer helps \"What can I make?\" suggest more of what you love."}
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={saving}
          aria-pressed={rating === 1}
          onClick={() => rate(rating === 1 ? null : 1)}
          className={`${base} ${rating === 1 ? "border-forest bg-forest-50 text-forest-dark" : off}`}
        >
          <Icon name="heart" size={17} filled={rating === 1} /> Loved it
        </button>
        <button
          type="button"
          disabled={saving}
          aria-pressed={rating === -1}
          onClick={() => rate(rating === -1 ? null : -1)}
          className={`${base} ${rating === -1 ? "border-brick bg-brick-50 text-brick" : off}`}
        >
          <Icon name="thumbsDown" size={17} filled={rating === -1} /> Not again
        </button>
      </div>
      {rating !== null && <p className="mt-2 text-xs text-ink-light">Tap your choice again to clear it.</p>}
    </div>
  );
});
