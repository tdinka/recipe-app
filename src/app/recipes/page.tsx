"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import { RecipeCard, type RecipeCardData } from "@/components/RecipeCard";
import { CATEGORIES } from "@/lib/constants";
import { Icon } from "@/components/Icon";

// The box's dividers: one color per category. The open tab colors the drawer behind the cards.
const ALL_COLOR = "#D3E0E7";
const FAVORITES_COLOR = "#E6CFDF";
const CATEGORY_COLORS: Record<string, string> = {
  Breakfast: "#F6DC93",
  Lunch: "#C9DFBE",
  Dinner: "#F3C3B4",
  Dessert: "#F2CBDA",
  Snack: "#F6D2A8",
  Drink: "#BBDAEA",
  Side: "#DCE3AE",
  "Sauce/Base": "#E2D0BC",
};

// Reads the current filter state from the URL bar directly, rather than via
// Next's useSearchParams() hook — sidesteps a Next.js 14.2.x bug where that
// hook combined with Suspense + force-dynamic rendering can crash the server
// with a stack overflow during response serialization.
function readFiltersFromLocation() {
  if (typeof window === "undefined") return { category: "", tag: "", q: "", fav: false, newest: false };
  const params = new URLSearchParams(window.location.search);
  return {
    category: params.get("category") ?? "",
    tag: params.get("tag") ?? "",
    q: params.get("q") ?? "",
    fav: params.get("fav") === "1",
    // "See all" under Recently added on Today: newest first, favorites not moved to the front.
    newest: params.get("sort") === "new",
  };
}

export default function RecipesPage() {
  // The server can't see the filters in the address, so they're read once the page is in the browser.
  const [filters, setFilters] = useState({ category: "", tag: "", q: "", fav: false, newest: false });
  const [filtersRead, setFiltersRead] = useState(false);
  const { category, tag, q, fav, newest } = filters;

  const [recipes, setRecipes] = useState<RecipeCardData[] | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [searchInput, setSearchInput] = useState("");

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (tag) params.set("tag", tag);
    if (q) params.set("q", q);
    // Always plain newest first: the All tab shows it as is, and the category tabs put favorites first themselves.
    params.set("sort", "new");
    const res = await fetch(`/api/recipes?${params.toString()}`);
    const json = await res.json();
    setRecipes(json.recipes ?? []);
  }, [tag, q]);

  useEffect(() => {
    const fromAddress = readFiltersFromLocation();
    setFilters(fromAddress);
    setSearchInput(fromAddress.q);
    setFiltersRead(true);
  }, []);

  useEffect(() => {
    if (filtersRead) load();
  }, [filtersRead, load]);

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

  // Tabs are filtered here rather than on the server, so switching between them is instant.
  // All is plain newest first, because favorites have their own tab. Category tabs still start with favorites.
  const all = recipes ?? [];
  const favoritesFirst = (list: RecipeCardData[]) => [...list].sort((a, b) => Number(b.rating === 1) - Number(a.rating === 1));
  const tabs = [
    { key: "", label: "All", title: newest ? "Recently added" : "All recipes", color: ALL_COLOR, items: all },
    { key: "fav", label: "Favorites", title: "Favorites", color: FAVORITES_COLOR, items: all.filter((r) => r.rating === 1) },
    ...CATEGORIES.map((c) => ({ key: c as string, label: c as string, title: c as string, color: CATEGORY_COLORS[c], items: favoritesFirst(all.filter((r) => r.category === c)) })),
  ].filter((t) => t.items.length > 0 || t.key === "" || t.key === "fav" || t.key === category);
  const openKey = fav ? "fav" : category;
  const open = tabs.find((t) => t.key === openKey) ?? tabs[0];
  const filtering = Boolean(tag || q);

  function openTab(key: string) {
    const params = new URLSearchParams(window.location.search);
    params.delete("fav");
    params.delete("category");
    params.delete("sort"); // picking a tab goes back to the usual order
    if (key === "fav") params.set("fav", "1");
    else if (key) params.set("category", key);
    window.history.pushState(null, "", `/recipes${params.toString() ? `?${params.toString()}` : ""}`);
    setFilters(readFiltersFromLocation());
  }

  // The phone's back button steps back through the tabs.
  useEffect(() => {
    const onBack = () => {
      const next = readFiltersFromLocation();
      setFilters(next);
      setSearchInput(next.q);
    };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);

  // Keep the open tab on screen. Moves only the row of tabs, never the page.
  const tabRow = useRef<HTMLDivElement>(null);
  const ready = recipes !== null;
  useEffect(() => {
    const row = tabRow.current;
    const el = row?.querySelector<HTMLElement>("[aria-selected=true]");
    if (row && el) row.scrollTo({ left: el.offsetLeft - (row.clientWidth - el.clientWidth) / 2, behavior: "smooth" });
  }, [openKey, ready]);

  function clearFilters() {
    window.history.pushState(null, "", "/recipes");
    setFilters({ category: "", tag: "", q: "", fav: false, newest: false });
    setSearchInput("");
  }

  function markFavorite(id: string, favorite: boolean) {
    setRecipes((list) => list?.map((r) => (r.id === id ? { ...r, rating: favorite ? 1 : null } : r)) ?? null);
  }

  return (
    <div>
      <div className="flex gap-2">
        <form onSubmit={(e) => { e.preventDefault(); updateParam("q", searchInput); }} className="relative min-w-0 flex-1">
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
            aria-label="Search your recipes"
            className="input min-h-[46px] !pl-11"
            placeholder={recipes && !filtering ? `Search ${recipes.length} recipes` : "Search your recipes"}
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              // Clearing the box shows everything again without needing to press search.
              if (e.target.value === "" && q) updateParam("q", "");
            }}
          />
        </form>
        <Link href="/recipes/ideas" aria-label="What can I make?" title="What can I make?" className="btn-secondary shrink-0 !px-3.5">
          <Icon name="idea" size={20} /> <span className="hidden sm:inline">What can I make?</span>
        </Link>
      </div>

      <div
        ref={tabRow}
        role="tablist"
        aria-label="Categories"
        className="relative -mx-4 mt-4 flex items-end gap-1 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((t) => (
          <button
            key={t.key || "all"}
            type="button"
            role="tab"
            aria-selected={t.key === open.key}
            onClick={() => openTab(t.key)}
            style={{ backgroundColor: t.color }}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-t-xl font-semibold text-ink ${
              t.key === open.key ? "h-12 px-5 text-[15px]" : "h-10 px-3.5 text-sm opacity-80 hover:opacity-100"
            }`}
          >
            {t.key === "fav" && <Icon name="heart" size={15} filled={open.key === "fav"} />}
            {t.label}
          </button>
        ))}
      </div>

      <section
        role="tabpanel"
        aria-label={open.title}
        style={{ backgroundColor: open.color }}
        className="-mx-4 -mb-32 min-h-[75vh] px-4 pb-32 pt-4 sm:mx-0 sm:mb-0 sm:min-h-[60vh] sm:rounded-b-2xl sm:rounded-tr-2xl sm:p-6"
      >
        <div className="flex min-h-[40px] items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h1 className="font-display text-[1.75rem] leading-tight text-ink">{open.title}</h1>
            <p className="text-sm text-ink/75">{recipes ? open.items.length : ""}</p>
          </div>
          {tags.length > 0 && (
            <select
              aria-label="Filter by tag"
              className={`min-h-[38px] max-w-[45%] appearance-none truncate rounded-lg px-3 text-sm font-medium ${tag ? "bg-ink text-white" : "bg-white/60 text-ink"}`}
              value={tag}
              onChange={(e) => updateParam("tag", e.target.value)}
            >
              <option value="">Any tag ▾</option>
              {tags.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
        </div>

        {recipes && open.items.length === 0 && (
          <div className="card mt-4 p-8 text-center">
            {filtering ? (
              <>
                <p className="font-display text-xl text-ink">{all.length > 0 ? `No matches in ${open.title}.` : "No recipes match."}</p>
                {all.length > 0 && (
                  <button className="btn-primary mt-4" onClick={() => openTab("")}>See {all.length} in all recipes</button>
                )}
                <button className="btn-secondary mt-4 sm:ml-2" onClick={clearFilters}>Clear the search</button>
              </>
            ) : open.key === "fav" ? (
              <>
                <p className="font-display text-xl text-ink">No favorites yet.</p>
                <p className="mt-2 text-sm text-ink-light">Tap the heart on any recipe and it&apos;ll show up here.</p>
              </>
            ) : (
              <>
                <p className="font-display text-xl text-ink">Nothing here yet.</p>
                <p className="mt-2 text-sm text-ink-light">Paste a link from any recipe site to start filling your box.</p>
                <Link href="/recipes/new" className="btn-primary mt-4 inline-flex">Add a recipe</Link>
              </>
            )}
          </div>
        )}

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {open.items.map((r) => (
            <RecipeCard
              key={r.id}
              recipe={r}
              hideCategory={open.key !== "" && open.key !== "fav"}
              onFavorite={(favorite) => markFavorite(r.id, favorite)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
