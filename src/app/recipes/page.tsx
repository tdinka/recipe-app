"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { RecipeCard, type RecipeCardData } from "@/components/RecipeCard";
import { CATEGORIES } from "@/lib/constants";
import { Icon } from "@/components/Icon";

// Reads the current filter state from the URL bar directly, rather than via
// Next's useSearchParams() hook — sidesteps a Next.js 14.2.x bug where that
// hook combined with Suspense + force-dynamic rendering can crash the server
// with a stack overflow during response serialization.
function readFiltersFromLocation() {
  if (typeof window === "undefined") return { category: "", tag: "", q: "", fav: false };
  const params = new URLSearchParams(window.location.search);
  return {
    category: params.get("category") ?? "",
    tag: params.get("tag") ?? "",
    q: params.get("q") ?? "",
    fav: params.get("fav") === "1",
  };
}

export default function RecipesPage() {
  const [filters, setFilters] = useState(() => readFiltersFromLocation());
  const { category, tag, q, fav } = filters;

  const [recipes, setRecipes] = useState<RecipeCardData[] | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [searchInput, setSearchInput] = useState(q);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (category) params.set("category", category);
    if (tag) params.set("tag", tag);
    if (q) params.set("q", q);
    const res = await fetch(`/api/recipes?${params.toString()}`);
    const json = await res.json();
    setRecipes(json.recipes ?? []);
  }, [category, tag, q]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetch("/api/tags").then((r) => r.json()).then((json) => setTags(json.tags ?? []));
  }, []);

  function updateParam(key: string, value: string) {
    const params = new URLSearchParams(window.location.search);
    if (value) params.set(key, value);
    else params.delete(key);
    const newUrl = `/recipes${params.toString() ? `?${params.toString()}` : ""}`;
    window.history.pushState(null, "", newUrl);
    setFilters(readFiltersFromLocation());
  }

  // Favorites is filtered here rather than on the server: the whole box is already loaded.
  const shown = fav ? recipes?.filter((r) => r.rating === 1) : recipes;
  const pinned = shown?.filter((r) => r.pinned) ?? [];
  const unpinned = shown?.filter((r) => !r.pinned) ?? [];

  function clearFilters() {
    window.history.pushState(null, "", "/recipes");
    setFilters({ category: "", tag: "", q: "", fav: false });
    setSearchInput("");
  }

  const filtering = Boolean(category || tag || q || fav);

  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Recipes</h1>
          <p className="mt-0.5 text-sm text-ink-light">
            {shown ? `${shown.length} ${fav ? "favorite" : "recipe"}${shown.length === 1 ? "" : "s"}` : "Loading…"}
          </p>
        </div>
        <Link href="/recipes/ideas" className="btn-secondary shrink-0">
          <Icon name="idea" size={18} /> What can I make?
        </Link>
      </div>

      <form
        onSubmit={(e) => { e.preventDefault(); updateParam("q", searchInput); }}
        className="relative mt-4"
      >
        <svg
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-light"
          width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <line x1="21" y1="21" x2="16.5" y2="16.5" />
        </svg>
        <input
          type="search"
          enterKeyHint="search"
          className="input !rounded-xl !pl-11"
          placeholder="Search your recipes"
          value={searchInput}
          onChange={(e) => {
            setSearchInput(e.target.value);
            // Clearing the box shows everything again without needing to press search.
            if (e.target.value === "" && q) updateParam("q", "");
          }}
        />
      </form>

      {/* One row of filters to swipe through, instead of menus. */}
      <div className="chip-row mt-3">
        <button type="button" className={`chip ${!category && !fav ? "chip-on" : ""}`} onClick={() => { updateParam("category", ""); updateParam("fav", ""); }}>
          All
        </button>
        <button type="button" aria-pressed={fav} className={`chip ${fav ? "chip-on" : ""}`} onClick={() => updateParam("fav", fav ? "" : "1")}>
          <Icon name="heart" size={15} /> Favorites
        </button>
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={category === c}
            className={`chip ${category === c ? "chip-on" : ""}`}
            onClick={() => updateParam("category", category === c ? "" : c)}
          >
            {c}
          </button>
        ))}
        {tags.length > 0 && (
          <select
            aria-label="Filter by tag"
            className={`chip appearance-none pr-4 ${tag ? "chip-on" : ""}`}
            value={tag}
            onChange={(e) => updateParam("tag", e.target.value)}
          >
            <option value="">Tags ▾</option>
            {tags.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
      </div>

      {fav && recipes && recipes.length > 0 && shown?.length === 0 && (
        <div className="card mt-8 p-8 text-center">
          <p className="font-display text-xl text-ink">No favorites yet.</p>
          <p className="mt-2 text-sm text-ink-light">
            After you cook something, tap Loved it at the bottom of the recipe and it&apos;ll show up here.
          </p>
        </div>
      )}

      {recipes && recipes.length === 0 && (
        <div className="card mt-8 p-8 text-center">
          {filtering ? (
            <>
              <p className="font-display text-xl text-ink">No recipes match.</p>
              <button className="btn-secondary mt-4" onClick={clearFilters}>Show all recipes</button>
            </>
          ) : (
            <>
              <p className="font-display text-xl text-ink">Nothing here yet.</p>
              <p className="mt-2 text-sm text-ink-light">
                Paste a link from any recipe site to start filling your box.
              </p>
              <Link href="/recipes/new" className="btn-primary mt-4 inline-flex">Add your first recipe</Link>
            </>
          )}
        </div>
      )}

      {pinned.length > 0 && (
        <section className="mt-6">
          <h2 className="section-title">Pinned</h2>
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4">
            {pinned.map((r) => <RecipeCard key={r.id} recipe={r} onPinChange={load} />)}
          </div>
        </section>
      )}

      <section className="mt-6">
        {pinned.length > 0 && unpinned.length > 0 && (
          <h2 className="section-title mb-3">All recipes</h2>
        )}
        <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4">
          {unpinned.map((r) => <RecipeCard key={r.id} recipe={r} onPinChange={load} />)}
        </div>
      </section>
    </div>
  );
}
