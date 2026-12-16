"use client";

import { useState } from "react";
import { Icon } from "@/components/Icon";

// The one way to mark a favorite: on recipe cards and on the recipe's photo.
export function HeartButton({
  recipeId,
  title,
  favorite,
  onChange,
}: {
  recipeId: string;
  title: string;
  favorite: boolean;
  onChange: (favorite: boolean) => void;
}) {
  const [saving, setSaving] = useState(false);

  async function toggle() {
    const next = !favorite;
    onChange(next);
    setSaving(true);
    try {
      const res = await fetch(`/api/recipes/${recipeId}/favorite`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ favorite: next }),
      });
      if (!res.ok) throw new Error("favorite failed");
    } catch {
      onChange(!next);
      alert("Couldn't save that. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={saving}
      aria-pressed={favorite}
      aria-label={favorite ? `Remove ${title} from favorites` : `Add ${title} to favorites`}
      title={favorite ? "A favorite" : "Add to favorites"}
      className={`flex h-9 w-9 items-center justify-center rounded-lg bg-white shadow-sm transition-colors ${
        favorite ? "text-brand" : "text-ink-light hover:text-brand"
      }`}
    >
      <Icon name="heart" size={18} filled={favorite} />
    </button>
  );
}
