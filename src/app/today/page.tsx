"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { addDays, format, startOfWeek } from "date-fns";
import { RecipeCard, type RecipeCardData } from "@/components/RecipeCard";
import { MEAL_TYPES } from "@/lib/constants";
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
  const others = todays.filter((e) => e !== hero);

  const favorites = (recipes ?? []).filter((r) => r.rating === 1 || r.pinned).slice(0, 10);
  const favoriteIds = new Set(favorites.map((r) => r.id));
  const recent = [...(recipes ?? [])]
    .filter((r) => !favoriteIds.has(r.id))
    .slice(0, 6);

  return (
    <div className="mx-auto max-w-3xl">
      <p className="text-sm font-medium text-ink-light">{format(today, "EEEE, MMMM d")}</p>
      <h1 className="page-title mt-0.5">{hero && hero.mealType !== "Dinner" ? "Today" : "Tonight"}</h1>

      {recipes && recipes.length <= 5 && <GettingStarted firstRecipeId={recipes[0].id} />}

      {/* What's for dinner */}
      <section className="mt-4">
        {entries === null || (recipes === null && !hero) ? (
          <div className="h-56 animate-pulse rounded-3xl bg-linen-200" />
        ) : hero ? (
          <Link href={`/recipes/${hero.recipe.id}`} className="group relative block overflow-hidden rounded-3xl bg-ink">
            <div className="relative h-60 w-full sm:h-80">
              {hero.recipe.imageUrl ? (
                <Image
                  src={proxiedImageUrl(hero.recipe.imageUrl)}
                  alt=""
                  fill
                  priority
                  className="object-cover opacity-90 transition-transform duration-500 group-hover:scale-[1.02]"
                  unoptimized
                />
              ) : (
                <div className="h-full w-full bg-forest" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
            </div>
            <div className="absolute inset-x-0 bottom-0 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-white/80">{hero.mealType}</p>
              <p className="mt-1 font-display text-2xl leading-tight text-white sm:text-3xl">{hero.recipe.title}</p>
              <span className="mt-3 inline-flex min-h-[40px] items-center rounded-lg bg-white px-4 text-sm font-semibold text-ink">
                Open recipe →
              </span>
            </div>
          </Link>
        ) : (
          <div className="rounded-3xl border border-dashed border-linen-400 bg-white px-5 py-8 text-center">
            <p className="font-display text-xl text-ink">Nothing planned yet.</p>
            <p className="mt-1 text-sm text-ink-light">Pick something from your box, or get ideas from what you have.</p>
            <div className="mt-4 flex flex-col justify-center gap-2 sm:flex-row">
              <Link href="/meal-plan" className="btn-primary">Plan dinner</Link>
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

      {/* The week at a glance */}
      <section className="mt-9">
        <div className="flex items-baseline justify-between">
          <h2 className="section-title">This week</h2>
          <Link href="/meal-plan" className="text-sm font-semibold text-brick">Open plan</Link>
        </div>
        <div className="chip-row mt-3 !gap-2.5 sm:!flex-nowrap">
          {days.map((day) => {
            const dateStr = format(day, "yyyy-MM-dd");
            const dayEntries = (entries ?? []).filter((e) => e.date === dateStr);
            const dinner = dayEntries.find((e) => e.mealType === "Dinner") ?? dayEntries[0];
            const isToday = dateStr === todayStr;
            return (
              <Link
                key={dateStr}
                href="/meal-plan"
                className={`flex h-[104px] w-[108px] shrink-0 flex-col rounded-2xl border p-3 sm:w-auto sm:flex-1 ${
                  isToday ? "border-ink bg-ink text-white" : "border-linen-300/70 bg-white text-ink"
                }`}
              >
                <span className={`text-xs font-semibold uppercase tracking-wider ${isToday ? "text-white/70" : "text-ink-light"}`}>
                  {format(day, "EEE d")}
                </span>
                <span className={`mt-1.5 line-clamp-3 text-[13px] leading-snug ${dinner ? "font-medium" : isToday ? "text-white/60" : "text-ink-light/70"}`}>
                  {dinner ? dinner.recipe.title : "Open"}
                </span>
                {dayEntries.length > 1 && (
                  <span className={`mt-auto text-[11px] ${isToday ? "text-white/70" : "text-ink-light"}`}>+{dayEntries.length - 1} more</span>
                )}
              </Link>
            );
          })}
        </div>
      </section>

      {/* Shortcuts */}
      <section className="mt-9 grid grid-cols-2 gap-3">
        <Link href="/recipes/ideas" className="card flex flex-col gap-1 p-4 hover:border-linen-400">
          <Icon name="idea" size={22} className="mb-1 text-brick" />
          <span className="font-display text-lg leading-tight text-ink">What can I make?</span>
          <span className="text-xs text-ink-light">Ideas from what you have</span>
        </Link>
        <Link href="/grocery-list" className="card flex flex-col gap-1 p-4 hover:border-linen-400">
          <Icon name="list" size={22} className="mb-1 text-brick" />
          <span className="font-display text-lg leading-tight text-ink">Grocery list</span>
          <span className="text-xs text-ink-light">Shared with the family</span>
        </Link>
      </section>

      {favorites.length > 0 && (
        <section className="mt-9">
          <div className="flex items-baseline justify-between">
            <h2 className="section-title">Family favorites</h2>
            <Link href="/recipes" className="text-sm font-semibold text-brick">All recipes</Link>
          </div>
          <div className="chip-row mt-3 !gap-3 sm:!flex-nowrap sm:overflow-x-auto">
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
            {favorites.length === 0 && <Link href="/recipes" className="text-sm font-semibold text-brick">All recipes</Link>}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3">
            {recent.map((r) => <RecipeCard key={r.id} recipe={r} />)}
          </div>
        </section>
      )}
    </div>
  );
}
