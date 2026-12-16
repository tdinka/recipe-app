"use client";

import { useEffect, useMemo, useState, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { addDays, startOfWeek, format } from "date-fns";
import { MEAL_TYPES } from "@/lib/constants";
import { proxiedImageUrl } from "@/lib/image-proxy";
import { GroceryChecklist } from "@/components/GroceryChecklist";
import { Icon } from "@/components/Icon";

interface PlanEntry {
  id: string;
  date: string;
  mealType: string;
  scale: number;
  recipe: { id: string; title: string; imageUrl: string | null };
}
interface RecipeOption { id: string; title: string; imageUrl: string | null; rating?: number | null }

const mealOrder = (m: string) => MEAL_TYPES.indexOf(m as (typeof MEAL_TYPES)[number]);

function Thumb({ url, title, size }: { url: string | null; title: string; size: string }) {
  return (
    <span className={`relative block shrink-0 overflow-hidden rounded-xl bg-linen-200 ${size}`}>
      {url ? (
        <Image src={proxiedImageUrl(url)} alt="" fill sizes="56px" className="object-cover" unoptimized />
      ) : (
        <span className="flex h-full items-center justify-center font-display text-lg text-linen-400">
          {title.slice(0, 1).toUpperCase()}
        </span>
      )}
    </span>
  );
}

export default function MealPlanPage() {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [entries, setEntries] = useState<PlanEntry[]>([]);
  const [recipes, setRecipes] = useState<RecipeOption[]>([]);
  const [recipesLoaded, setRecipesLoaded] = useState(false);
  const [pickerDate, setPickerDate] = useState<Date | null>(null);
  const [pickerMeal, setPickerMeal] = useState<string>("Dinner");
  const [pickerSearch, setPickerSearch] = useState("");
  const [showChecklist, setShowChecklist] = useState(false);
  // Set in the browser only, so the server's clock/time zone can't disagree with the phone's.
  const [todayStr, setTodayStr] = useState<string | null>(null);

  useEffect(() => { setTodayStr(format(new Date(), "yyyy-MM-dd")); }, []);

  // An empty day on Today links here with that day's picker already open.
  useEffect(() => {
    const day = new URLSearchParams(window.location.search).get("add");
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
    window.history.replaceState(null, "", window.location.pathname);
    setPickerDate(new Date(`${day}T12:00:00`));
  }, []);

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const start = format(days[0], "yyyy-MM-dd");
  const end = format(days[6], "yyyy-MM-dd");
  const isThisWeek = todayStr === null || days.some((d) => format(d, "yyyy-MM-dd") === todayStr);

  const loadEntries = useCallback(async () => {
    const res = await fetch(`/api/meal-plan?start=${start}&end=${end}`);
    const json = await res.json();
    setEntries(json.entries ?? []);
  }, [start, end]);

  useEffect(() => { loadEntries(); }, [loadEntries]);

  useEffect(() => {
    fetch("/api/recipes").then((r) => r.json()).then((json) => {
      if (!json.recipes) return;
      setRecipes(
        json.recipes.map((r: RecipeOption) => ({ id: r.id, title: r.title, imageUrl: r.imageUrl, rating: r.rating }))
      );
      setRecipesLoaded(true);
    });
  }, []);

  async function addEntry(recipeId: string) {
    if (!pickerDate) return;
    await fetch("/api/meal-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: format(pickerDate, "yyyy-MM-dd"), mealType: pickerMeal, recipeId }),
    });
    setPickerDate(null);
    loadEntries();
  }

  async function removeEntry(id: string) {
    setEntries((list) => list.filter((e) => e.id !== id));
    await fetch(`/api/meal-plan/${id}`, { method: "DELETE" });
    loadEntries();
  }

  function openPicker(day: Date) {
    setPickerSearch("");
    setPickerMeal("Dinner");
    setPickerDate(day);
  }

  const filteredRecipes = recipes.filter((r) => r.title.toLowerCase().includes(pickerSearch.toLowerCase()));
  // Days that have already passed don't need shopping for.
  const shopFrom = todayStr && todayStr > start ? todayStr : start;
  const mealsToShop = entries.filter((e) => e.date >= shopFrom && e.date <= end).length;
  const plannedDinners = new Set(entries.filter((e) => e.mealType === "Dinner").map((e) => e.date)).size;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Meal plan</h1>
          <p className="mt-0.5 text-sm text-ink-light">
            {plannedDinners === 0 ? "No dinners planned this week yet" : `${plannedDinners} of 7 dinners planned`}
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-linen-200 p-1">
          <button
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink hover:bg-white"
            aria-label="Previous week"
            onClick={() => setWeekStart(addDays(weekStart, -7))}
          >
            ←
          </button>
          <button
            className="min-w-[120px] whitespace-nowrap px-1 text-center text-sm font-semibold text-ink"
            onClick={() => setWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 }))}
            title="Back to this week"
          >
            {isThisWeek ? "This week" : `${format(days[0], "MMM d")} – ${format(days[6], "MMM d")}`}
          </button>
          <button
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink hover:bg-white"
            aria-label="Next week"
            onClick={() => setWeekStart(addDays(weekStart, 7))}
          >
            →
          </button>
        </div>
      </div>

      {mealsToShop > 0 && (
        <button type="button" onClick={() => setShowChecklist(true)} className="btn-secondary mt-4 w-full sm:w-auto">
          {isThisWeek ? "Add this week to groceries" : "Add the week to groceries"}
        </button>
      )}
      {showChecklist && (
        <GroceryChecklist
          title={`${mealsToShop} planned ${mealsToShop === 1 ? "meal" : "meals"}, ${format(new Date(`${shopFrom}T00:00:00`), "EEE MMM d")} to ${format(days[6], "EEE MMM d")}`}
          query={`start=${shopFrom}&end=${end}`}
          showRecipes
          onClose={() => setShowChecklist(false)}
        />
      )}

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {days.map((day) => {
          const dateStr = format(day, "yyyy-MM-dd");
          const isToday = dateStr === todayStr;
          const dayEntries = entries
            .filter((e) => e.date === dateStr)
            .sort((a, b) => mealOrder(a.mealType) - mealOrder(b.mealType));
          return (
            <section
              key={dateStr}
              aria-label={format(day, "EEEE, MMMM d")}
              className={`rounded-2xl border bg-white p-3 ${isToday ? "border-ink" : "border-linen-300/70"}`}
            >
              <div className="flex items-center gap-2">
                <p className="font-display text-lg leading-none text-ink">{format(day, "EEE")}</p>
                <p className="text-sm text-ink-light">{format(day, "MMM d")}</p>
                {isToday && (
                  <span className="rounded-lg bg-ink px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">Today</span>
                )}
                <button
                  onClick={() => openPicker(day)}
                  aria-label={`Add a meal on ${format(day, "EEEE")}`}
                  className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg bg-linen-200 text-lg leading-none text-ink hover:bg-linen-300"
                >
                  +
                </button>
              </div>

              {dayEntries.length === 0 ? (
                <button
                  onClick={() => openPicker(day)}
                  className="mt-2 w-full rounded-xl py-2 text-left text-sm text-ink-light/80 hover:text-ink"
                >
                  Nothing planned
                </button>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {dayEntries.map((e) => (
                    <li key={e.id} className="flex items-center gap-2">
                      <Link href={`/recipes/${e.recipe.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-1 hover:bg-linen-100">
                        <Thumb url={e.recipe.imageUrl} title={e.recipe.title} size="h-12 w-12 xl:hidden" />
                        <span className="min-w-0">
                          <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink-light">
                            {e.mealType}
                            {e.scale !== 1 && <span className="ml-1 normal-case">· {e.scale === 0.5 ? "½×" : `${e.scale}×`}</span>}
                          </span>
                          <span className="line-clamp-2 text-[15px] font-medium leading-snug text-ink xl:text-sm">{e.recipe.title}</span>
                        </span>
                      </Link>
                      <button
                        onClick={() => removeEntry(e.id)}
                        aria-label={`Remove ${e.recipe.title}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-light hover:bg-linen-200 hover:text-danger xl:h-7 xl:w-7"
                      >
                        ✕
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {pickerDate && (
        <div className="sheet-backdrop" onClick={() => setPickerDate(null)}>
          <div className="sheet h-[88vh] sm:h-[70vh]" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Pick a recipe">
            <div className="flex items-center justify-between gap-3 ruled">
              <h2 className="font-display text-2xl text-ink">{format(pickerDate, "EEEE, MMM d")}</h2>
              <button onClick={() => setPickerDate(null)} className="text-sm font-semibold text-ink-light">Cancel</button>
            </div>
            <div className="chip-row mt-3 !mx-0 !px-0">
              {MEAL_TYPES.map((m) => (
                <button key={m} onClick={() => setPickerMeal(m)} className={`chip ${pickerMeal === m ? "chip-on" : ""}`}>
                  {m}
                </button>
              ))}
            </div>
            <input
              className="input mt-3 !rounded-xl"
              placeholder="Search your recipes"
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
            />
            <ul className="mt-2 flex-1 divide-y divide-linen-300/60 overflow-y-auto">
              {filteredRecipes.map((r) => (
                <li key={r.id}>
                  <button onClick={() => addEntry(r.id)} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-linen-100">
                    <Thumb url={r.imageUrl} title={r.title} size="h-12 w-12" />
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">{r.title}</span>
                    {r.rating === 1 && <span role="img" aria-label="Family favorite" className="text-brand"><Icon name="heart" size={16} filled /></span>}
                  </button>
                </li>
              ))}
              {filteredRecipes.length === 0 && (
                <li className="py-8 text-center text-sm text-ink-light">
                  {!recipesLoaded ? "Loading…" : recipes.length > 0 ? "No recipes match." : (
                    <>
                      <span className="block font-display text-xl text-ink">Add a recipe first</span>
                      <span className="mt-1 block">Then you can put it on any day.</span>
                      <Link href="/recipes/new" className="btn-primary mt-4 inline-flex">Add a recipe</Link>
                    </>
                  )}
                </li>
              )}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
