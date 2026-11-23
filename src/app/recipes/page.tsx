"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { RecipeCard, type RecipeCardData } from "@/components/RecipeCard";
import { CATEGORIES } from "@/lib/constants";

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

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl text-ink sm:text-3xl">Your Recipe Box</h1>
          <p className="mt-1 text-sm text-ink-light">
            {shown ? `${shown.length} ${fav ? "favorite" : "recipe"}${shown.length === 1 ? "" : "s"}` : "Loading…"}
          </p>
        </div>
        <Link href="/recipes/ideas" className="btn-primary shrink-0">
          ✨ What can I make?
        </Link>
      </div>

      {/* Phones: search on its own row, filters side by side below. Wider screens: one row. */}
      <div className="mt-5 grid grid-cols-2 gap-2 sm:mt-6 sm:flex sm:flex-wrap sm:gap-3">
        <form
          onSubmit={(e) => { e.preventDefault(); updateParam("q", searchInput); }}
          className="col-span-2 sm:min-w-[200px] sm:flex-1"
        >
          <input
            type="search"
            enterKeyHint="search"
            className="input"
            placeholder="Search your recipes…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </form>
        <select className="input sm:w-auto" value={category} onChange={(e) => updateParam("category", e.target.value)}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className="input sm:w-auto" value={tag} onChange={(e) => updateParam("tag", e.target.value)}>
          <option value="">All tags</option>
          {tags.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <button
          type="button"
          aria-pressed={fav}
          onClick={() => updateParam("fav", fav ? "" : "1")}
          className={`input col-span-2 w-auto whitespace-nowrap text-left sm:col-auto ${fav ? "border-forest bg-forest-50 font-semibold text-forest-dark" : ""}`}
        >
          👍 Favorites{fav ? " ✓" : ""}
        </button>
        {(category || tag || q || fav) && (
          <button className="btn-ghost col-span-2 sm:col-auto" onClick={clearFilters}>Clear filters</button>
        )}
      </div>

      {fav && recipes && recipes.length > 0 && shown?.length === 0 && (
        <div className="card mt-10 p-10 text-center">
          <p className="font-display text-xl text-ink">No favorites yet.</p>
          <p className="mt-2 text-sm text-ink-light">
            After you cook something, tap 👍 Loved it at the bottom of the recipe and it&apos;ll show up here.
          </p>
        </div>
      )}

      {recipes && recipes.length === 0 && (
        <div className="card mt-10 p-10 text-center">
          <p className="font-display text-xl text-ink">Nothing here yet.</p>
          <p className="mt-2 text-sm text-ink-light">
            Paste a link from any recipe site to start filling your box.
          </p>
          <Link href="/recipes/new" className="btn-primary mt-4 inline-flex">+ Add your first recipe</Link>
        </div>
      )}

      {pinned.length > 0 && (
        <section className="mt-5 sm:mt-6">
          <h2 className="font-display text-lg text-ink">📌 Pinned</h2>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
            {pinned.map((r) => <RecipeCard key={r.id} recipe={r} onPinChange={load} />)}
          </div>
        </section>
      )}

      <section className="mt-5 sm:mt-6">
        {pinned.length > 0 && unpinned.length > 0 && (
          <h2 className="mb-2 font-display text-lg text-ink">All recipes</h2>
        )}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          {unpinned.map((r) => <RecipeCard key={r.id} recipe={r} onPinChange={load} />)}
        </div>
      </section>
    </div>
  );
}
