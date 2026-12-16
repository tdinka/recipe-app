"use client";

import { prettyQuantity } from "@/lib/display";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { SECTIONS } from "@/lib/grocery";
import type { ChecklistItem, ChecklistStatus } from "@/lib/grocery-checklist";

const HAVE_NOTE: Record<ChecklistStatus, string> = {
  needed: "",
  "on-list": "Already on your list",
  pantry: "",
  basic: "Kitchen basic",
};

// The sheet behind "Add to groceries": everything a recipe (or a week) needs, with
// what the family already has left unticked. Only ticked items are added.
export function GroceryChecklist({
  title,
  query,
  showRecipes = false,
  onClose,
}: {
  title: string;
  /** What to shop for: "recipeId=…&scale=…" or "start=…&end=…". */
  query: string;
  /** Say which recipe each item is for (useful for a whole week). */
  showRecipes?: boolean;
  onClose: () => void;
}) {
  const [items, setItems] = useState<ChecklistItem[] | null>(null);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const [added, setAdded] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`/api/grocery-list/checklist?${query}`, { cache: "no-store" });
      if (!res.ok) throw new Error("load failed");
      const list: ChecklistItem[] = (await res.json()).items ?? [];
      list.sort((a, b) => SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section) || a.name.localeCompare(b.name));
      setItems(list);
      setTicked(new Set(list.flatMap((item, i) => (item.status === "needed" ? [i] : []))));
    } catch {
      setError("Couldn't load the ingredients.");
    }
  }, [query]);

  useEffect(() => { load(); }, [load]);

  function toggle(i: number) {
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  }

  async function add() {
    if (!items || ticked.size === 0 || saving) return;
    setSaving(true);
    setError(null);
    try {
      const chosen = items.filter((_, i) => ticked.has(i)).map(({ name, quantity }) => ({ name, quantity }));
      const res = await fetch("/api/grocery-list/checklist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: chosen }),
      });
      if (!res.ok) throw new Error("add failed");
      setAdded(chosen.length);
    } catch {
      setError("That didn't save. Check your grocery list before trying again, in case some items were added.");
    } finally {
      setSaving(false);
    }
  }

  const row = (item: ChecklistItem, i: number) => {
    const on = ticked.has(i);
    const details = [
      item.amount && prettyQuantity(item.amount),
      showRecipes ? item.recipes.join(", ") : null,
      item.status === "pantry" ? `In your pantry: ${item.pantryItem}` : HAVE_NOTE[item.status] || null,
    ].filter(Boolean);
    return (
      <li key={i}>
        <label className="flex cursor-pointer items-start gap-3 border-b border-linen-300/60 py-2.5">
          <input type="checkbox" checked={on} onChange={() => toggle(i)} className="mt-0.5 h-5 w-5 shrink-0 rounded accent-forest" />
          <span className="min-w-0">
            <span className={`block font-medium ${on ? "text-ink" : "text-ink-light"}`}>{item.name}</span>
            {details.length > 0 && <span className="block text-xs text-ink-light">{details.join(" · ")}</span>}
            {item.status === "needed" && item.pantryItem && (
              <span className="block text-xs text-mustard-dark">Your pantry has: {item.pantryItem}</span>
            )}
          </span>
        </label>
      </li>
    );
  };

  const rows = (items ?? []).map((item, i) => ({ item, i }));
  const needed = rows.filter((r) => r.item.status === "needed");
  const have = rows.filter((r) => r.item.status !== "needed");

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Add to groceries">
        <div className="flex items-start justify-between gap-3 ruled">
          <div className="min-w-0">
            <h2 className="font-display text-2xl text-ink">Add to groceries</h2>
            <p className="truncate text-sm text-ink-light">{title}</p>
          </div>
          <button type="button" onClick={onClose} className="shrink-0 py-1 text-sm font-semibold text-ink-light">
            {added === null ? "Cancel" : "Close"}
          </button>
        </div>

        {added !== null ? (
          <div className="py-8 text-center" role="status">
            <p className="font-display text-xl text-ink">
              ✓ {added} {added === 1 ? "item" : "items"} added
            </p>
            <Link href="/grocery-list" className="btn-primary mt-5 inline-flex">See the grocery list</Link>
          </div>
        ) : (
          <>
            {!items && !error && <p className="py-10 text-center text-sm text-ink-light">Loading…</p>}
            {items && items.length === 0 && (
              <p className="py-10 text-center text-sm text-ink-light">There are no ingredients to add.</p>
            )}
            {items && items.length > 0 && (
              <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
                {needed.length > 0 && <ul>{needed.map((r) => row(r.item, r.i))}</ul>}
                {have.length > 0 && (
                  <>
                    <p className="label mt-5">You may already have these</p>
                    <ul>{have.map((r) => row(r.item, r.i))}</ul>
                  </>
                )}
              </div>
            )}
            {error && (
              <p className="mt-3 text-sm text-danger">
                {error}{" "}
                {!items && <button type="button" onClick={load} className="font-semibold underline">Try again</button>}
              </p>
            )}
            {items && items.length > 0 && (
              <button type="button" onClick={add} disabled={saving || ticked.size === 0} className="btn-primary mt-4 w-full shrink-0">
                {saving ? "Adding…" : ticked.size === 0 ? "Tick what you need" : `Add ${ticked.size} ${ticked.size === 1 ? "item" : "items"}`}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
