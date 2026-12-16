"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";

const HIDDEN_KEY = "recipe-box-getting-started-hidden";

/** The very first screen of a new household: one clear thing to do, and why. */
export function Welcome() {
  const next = [
    ["plan", "Plan your week", "Put recipes on the days you'll cook them."],
    ["list", "Shop from one list", "Send a recipe's ingredients to a list your family shares."],
    ["pot", "Cook step by step", "Big text, built-in timers, and swaps when you're out of something."],
  ] as const;
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="page-title">Welcome to Recipe Box</h1>
      <div className="card mt-5 p-6">
        <h2 className="font-display text-2xl leading-tight text-ink">Start with one recipe you love</h2>
        <p className="mt-2 text-ink-light">Paste a link, type it out, or snap a photo of a cookbook page. It takes about a minute.</p>
        <Link href="/recipes/new" className="btn-primary mt-5 w-full">Add your first recipe</Link>
        <Link href="/recipes/ideas" className="btn-secondary mt-2 w-full">No recipe handy? Get ideas</Link>
      </div>
      <h2 className="label mt-8">Then you can</h2>
      <ul className="mt-2 space-y-4">
        {next.map(([icon, title, text]) => (
          <li key={title} className="flex gap-3">
            <Icon name={icon} size={22} className="mt-0.5 text-brand-ink" />
            <span>
              <span className="block font-medium text-ink">{title}</span>
              <span className="block text-sm text-ink-light">{text}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface Progress { recipes: number; planned: boolean; groceries: boolean }

/** For households with their first few recipes: what to try next. Goes away once it's all been done. */
export function GettingStarted({ firstRecipeId }: { firstRecipeId: string }) {
  const [progress, setProgress] = useState<Progress | null>(null);

  useEffect(() => {
    if (window.localStorage.getItem(HIDDEN_KEY)) return;
    fetch("/api/onboarding", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setProgress)
      .catch(() => {});
  }, []);

  if (!progress || (progress.planned && progress.groceries)) return null;

  const steps = [
    { done: true, title: "Save your first recipe", text: "", href: "" },
    { done: progress.planned, title: "Plan a dinner", text: "Pick a day and put a recipe on it.", href: "/meal-plan" },
    { done: progress.groceries, title: "Make a grocery list from a recipe", text: "Open it and tap “Add all to groceries”.", href: `/recipes/${firstRecipeId}#groceries` },
  ];

  return (
    <section className="card mt-5 p-5" aria-label="Getting started">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-xl text-ink">Getting started</h2>
        <button
          type="button"
          onClick={() => { window.localStorage.setItem(HIDDEN_KEY, "1"); setProgress(null); }}
          className="py-1 text-sm font-semibold text-ink-light"
        >
          Hide
        </button>
      </div>
      <ul className="mt-2 divide-y divide-linen-300/60">
        {steps.map((s) => {
          const body = (
            <>
              <span
                aria-hidden
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs ${
                  s.done ? "border-forest bg-forest text-white" : "border-linen-400 bg-white"
                }`}
              >
                {s.done ? "✓" : ""}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block font-medium ${s.done ? "text-ink-light line-through" : "text-ink"}`}>{s.title}</span>
                {!s.done && <span className="block text-sm text-ink-light">{s.text}</span>}
              </span>
              {!s.done && <span aria-hidden className="text-ink-light">›</span>}
            </>
          );
          return (
            <li key={s.title}>
              {s.done ? (
                <div className="flex items-center gap-3 py-3">{body}</div>
              ) : (
                <Link href={s.href} className="flex items-center gap-3 py-3">{body}</Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
