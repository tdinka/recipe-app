"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { addDays, format, startOfWeek } from "date-fns";
import { RecipeCard, type RecipeCardData } from "@/components/RecipeCard";
import { MEAL_TYPES } from "@/lib/constants";
import { prettyMinutes } from "@/lib/display";
import { proxiedImageUrl } from "@/lib/image-proxy";
import { GettingStarted, Welcome } from "@/components/GettingStarted";
import { Icon } from "@/components/Icon";

interface PlanEntry {
  id: string;
  date: string;
  mealType: string;
  recipe: { id: string; title: string; imageUrl: string | null };
}

const mealOrder = (m: string) => MEAL_TYPES.indexOf(m as (typeof MEAL_TYPES)[number]);

export default function TodayPage() {
  // The date comes from the phone, not the server, so "today" is always the family's today.
  const [today, setToday] = useState<Date | null>(null);
  const [entries, setEntries] = useState<PlanEntry[] | null>(null);
  const [toBuy, setToBuy] = useState<string[] | null>(null);
  const [recipes, setRecipes] = useState<RecipeCardData[] | null>(null);

  useEffect(() => {
    const now = new Date();
    setToday(now);
    const weekStart = startOfWeek(now, { weekStartsOn: 1 });
    const start = format(weekStart, "yyyy-MM-dd");
    const end = format(addDays(weekStart, 6), "yyyy-MM-dd");
    fetch(`/api/meal-plan?start=${start}&end=${end}`)
      .then((r) => r.json())
      .then((json) => setEntries(json.entries ?? []))
      .catch(() => setEntries([]));
    fetch("/api/grocery-list")
      .then((r) => r.json())
      .then((json) => setToBuy((json.items ?? []).filter((i: { checked: boolean }) => !i.checked).map((i: { name: string }) => i.name)))
      .catch(() => {});
    fetch("/api/recipes")
      .then((r) => r.json())
      .then((json) => { if (json.recipes) setRecipes(json.recipes); })
      .catch(() => {}); // Not "no recipes": a failed load must not look like a brand-new box.
  }, []);

  if (!today) return null;
  if (recipes && recipes.length === 0) return <Welcome />;

  const todayStr = format(today, "yyyy-MM-dd");
  const weekStart = startOfWeek(today, { weekStartsOn: 1 });
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  const todays = (entries ?? []).filter((e) => e.date === todayStr).sort((a, b) => mealOrder(a.mealType) - mealOrder(b.mealType));
  const hero = todays.find((e) => e.mealType === "Dinner") ?? todays[todays.length - 1];
  const heroRecipe = recipes?.find((r) => r.id === hero?.recipe.id);
  const heroMinutes = heroRecipe ? (heroRecipe.prepMinutes ?? 0) + (heroRecipe.cookMinutes ?? 0) || heroRecipe.totalMinutes : null;
  const others = todays.filter((e) => e !== hero);

  const favorites = (recipes ?? []).filter((r) => r.rating === 1 || r.pinned).slice(0, 10);
  const favoriteIds = new Set(favorites.map((r) => r.id));
  const recent = [...(recipes ?? [])]
    .filter((r) => !favoriteIds.has(r.id))
    .slice(0, 6);

  return (
    <div className="mx-auto max-w-2xl lg:max-w-none">
      <p className="text-sm font-medium text-ink-light">{format(today, "EEEE, MMMM d")}</p>

      {recipes && recipes.length <= 5 && <GettingStarted firstRecipeId={recipes[0].id} />}

      <div className="mt-2 lg:grid lg:grid-cols-12 lg:items-start lg:gap-8">
      {/* What's for dinner, as a recipe card */}
      <section className="lg:col-span-7">
        {entries === null || (recipes === null && !hero) ? (
          <div className="h-80 animate-pulse rounded-card bg-linen-200" />
        ) : hero ? (
          <div className="card p-4 sm:p-5">
            <Link href={`/recipes/${hero.recipe.id}`} className="block">
              <h1 className="page-title ruled break-words !text-[1.75rem] sm:!text-[2.125rem]">{hero.recipe.title}</h1>
              {hero.recipe.imageUrl && (
                <div className="relative mt-3 h-52 w-full overflow-hidden rounded-lg bg-linen-200 sm:h-72">
                  <Image src={proxiedImageUrl(hero.recipe.imageUrl)} alt="" fill priority className="object-cover" unoptimized />
                </div>
              )}
              <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-light">
                <span className="font-semibold text-ink">{hero.mealType === "Dinner" ? "Tonight" : `${hero.mealType} today`}</span>
                {heroMinutes ? <span>{prettyMinutes(heroMinutes)}</span> : null}
                {heroRecipe?.servings ? <span>{heroRecipe.servings} servings</span> : null}
              </p>
            </Link>
            <Link href={`/recipes/${hero.recipe.id}?cook=1`} className="btn-primary mt-4 w-full">
              <Icon name="pot" size={18} /> Start cooking
            </Link>
          </div>
        ) : (
          <div className="card px-5 py-7">
            <h1 className="page-title ruled !text-[1.75rem]">Nothing planned tonight</h1>
            <p className="mt-3 text-sm text-ink-light">Pick something from your box, or get ideas from what you have.</p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Link href={`/meal-plan?add=${todayStr}`} className="btn-primary">Plan dinner</Link>
              <Link href="/recipes/ideas" className="btn-secondary"><Icon name="idea" size={18} /> What can I make?</Link>
            </div>
          </div>
        )}

        {others.length > 0 && (
          <ul className="mt-3 divide-y divide-linen-300/70 rounded-2xl border border-linen-300/70 bg-white">
            {others.map((e) => (
              <li key={e.id}>
                <Link href={`/recipes/${e.recipe.id}`} className="flex items-center gap-3 px-4 py-3">
                  <span className="w-20 shrink-0 text-xs font-semibold uppercase tracking-wider text-ink-light">{e.mealType}</span>
                  <span className="min-w-0 flex-1 truncate font-medium text-ink">{e.recipe.title}</span>
                  <span aria-hidden className="text-ink-light">›</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="lg:col-span-5">
      {/* The whole week at a glance, no swiping */}
      <section className="mt-7 lg:mt-0">
        <div className="flex items-baseline justify-between">
          <h2 className="section-title">This week</h2>
          <Link href="/meal-plan" className="text-sm font-semibold text-brand-ink">Open plan</Link>
        </div>
        <div className="mt-2 grid grid-cols-7 gap-1">
          {days.map((day) => {
            const dateStr = format(day, "yyyy-MM-dd");
            const dayEntries = (entries ?? []).filter((e) => e.date === dateStr);
            const meal = dayEntries.find((e) => e.mealType === "Dinner") ?? dayEntries[0];
            const isToday = dateStr === todayStr;
            const past = dateStr < todayStr;
            const label = `${format(day, "EEEE d")}: ${meal ? meal.recipe.title : past ? "nothing planned" : "add a meal"}`;
            return (
              <Link
                key={dateStr}
                href={meal ? `/recipes/${meal.recipe.id}` : past ? "/meal-plan" : `/meal-plan?add=${dateStr}`}
                aria-label={label}
                title={label}
                className={`relative flex flex-col items-center rounded-xl px-1 py-2 hover:bg-white ${isToday ? "bg-white ring-[1.5px] ring-ink" : ""}`}
              >
                <span className="text-xs text-ink-light">{format(day, "EEEEE")}</span>
                <span className="font-display text-base leading-tight text-ink">{format(day, "d")}</span>
                <span
                  className={`relative mt-1.5 flex aspect-square w-full max-w-[52px] items-center justify-center overflow-hidden rounded-md text-ink-light ${
                    meal ? "bg-linen-200" : past ? "" : "border-[1.5px] border-dashed border-linen-400"
                  }`}
                >
                  {meal?.recipe.imageUrl ? (
                    <Image src={proxiedImageUrl(meal.recipe.imageUrl)} alt="" fill className="object-cover" unoptimized />
                  ) : meal ? (
                    <Icon name="pot" size={18} />
                  ) : past ? null : (
                    <Icon name="plus" size={16} />
                  )}
                </span>
                {dayEntries.length > 1 && <span className="mt-1 text-[11px] leading-none text-ink-light">+{dayEntries.length - 1}</span>}
              </Link>
            );
          })}
        </div>
      </section>

      {/* Shortcuts */}
      <section className="card mt-5 divide-y divide-linen-300">
        <Link href="/grocery-list" className="flex items-center gap-4 px-4 py-3.5">
          <Icon name="list" size={22} className="shrink-0 text-brand-ink" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-ink">
              {toBuy === null ? "Grocery list" : toBuy.length === 0 ? "Nothing to buy" : toBuy.length === 1 ? "1 thing to buy" : `${toBuy.length} things to buy`}
            </span>
            <span className="block truncate text-sm text-ink-light">{toBuy && toBuy.length > 0 ? toBuy.slice(0, 4).join(", ") : "Shared with the family"}</span>
          </span>
        </Link>
        <Link href="/recipes/ideas" className="flex items-center gap-4 px-4 py-3.5">
          <Icon name="idea" size={22} className="shrink-0 text-brand-ink" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-ink">What can I make?</span>
            <span className="block text-sm text-ink-light">Ideas from what you have</span>
          </span>
        </Link>
      </section>
      </div>
      </div>

      {favorites.length > 0 && (
        <section className="mt-9">
          <div className="flex items-baseline justify-between">
            <h2 className="section-title">Family favorites</h2>
            <Link href="/recipes" className="text-sm font-semibold text-brand-ink">All recipes</Link>
          </div>
          <div className="chip-row mt-3 !gap-3 !pb-4 sm:!flex-nowrap sm:overflow-x-auto">
            {favorites.map((r) => (
              <div key={r.id} className="w-40 shrink-0 sm:w-44">
                <RecipeCard recipe={r} />
              </div>
            ))}
          </div>
        </section>
      )}

      {recent.length > 0 && (
        <section className="mt-9">
          <div className="flex items-baseline justify-between">
            <h2 className="section-title">Recently added</h2>
            {favorites.length === 0 && <Link href="/recipes" className="text-sm font-semibold text-brand-ink">All recipes</Link>}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
            {recent.map((r) => <RecipeCard key={r.id} recipe={r} />)}
          </div>
        </section>
      )}
    </div>
  );
}
