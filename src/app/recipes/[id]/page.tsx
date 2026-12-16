"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useParams, useRouter } from "next/navigation";
import { addDays, format } from "date-fns";
import { MEAL_TYPES } from "@/lib/constants";
import { CookMode } from "@/components/CookMode";
import { GroceryChecklist } from "@/components/GroceryChecklist";
import { scaleItemText, scaleQuantityText, formatScaledNumber } from "@/lib/scale-quantity";
import { convertMeasure, convertTemperatures, reparsed, UNIT_SYSTEMS, type UnitSystem } from "@/lib/units";
import { startsGroup, type ParsedIngredient } from "@/lib/ingredient-parser";
import { PhotoPicker, type SelectedPhoto } from "@/components/PhotoPicker";
import { proxiedImageUrl } from "@/lib/image-proxy";
import { RecipeNotes } from "@/components/RecipeNotes";
import { PinButton } from "@/components/PinButton";
import { RecipeRating, type Rating } from "@/components/RecipeRating";
import { ServingSuggestions } from "@/components/ServingSuggestions";
import type { ServingSuggestion } from "@/lib/serving-suggestions";
import { IngredientSwap } from "@/components/IngredientSwap";
import type { ActiveSwap, ActiveSwaps, SwapPart } from "@/lib/recipe-swaps";

interface RecipeDetail {
  id: string;
  title: string;
  sourceUrl: string | null;
  imageUrl: string | null;
  imageAttributionName: string | null;
  imageAttributionUrl: string | null;
  description: string | null;
  servings: number | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  totalMinutes: number | null;
  category: string | null;
  cuisine: string | null;
  notes: string | null;
  pinned: boolean;
  aiGenerated: boolean;
  rating: Rating;
  servingSuggestions: ServingSuggestion[] | null;
  ingredients: ParsedIngredient[];
  instructions: string[];
  swaps: ActiveSwaps;
  tags: string[];
}

function toggleIn(set: Set<number>, i: number): Set<number> {
  const next = new Set(set);
  if (next.has(i)) {
    next.delete(i);
  } else {
    next.add(i);
  }
  return next;
}

// Two arrows passing each other: "swap this ingredient for something else".
function SwapIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 3l4 4-4 4" />
      <path d="M3 7h18" />
      <path d="M7 21l-4-4 4-4" />
      <path d="M21 17H3" />
    </svg>
  );
}

// The usual undo arrow (points left, then curls back): "undo the swap".
function UndoIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
}

// A shopping cart: "add this to the grocery list".
function CartIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="8" cy="21" r="1" />
      <circle cx="19" cy="21" r="1" />
      <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
    </svg>
  );
}

// A tick: "it's on the grocery list".
function ListAddedIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

const UNITS_KEY = "recipe-box-units";
const ICON_HELP_KEY = "recipe-box-icon-help-seen";

export default function RecipeDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [recipe, setRecipe] = useState<RecipeDetail | null>(null);
  const [notFound, setNotFound] = useState(false);

  const [planDate, setPlanDate] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [showPlan, setShowPlan] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [planMealType, setPlanMealType] = useState<string>("Dinner");
  const [planStatus, setPlanStatus] = useState<string | null>(null);

  const SCALE_OPTIONS = [0.5, 1, 2];
  const [scale, setScale] = useState(1);
  // Metric or US amounts. Remembered on this device; the saved recipe isn't changed.
  const [units, setUnits] = useState<UnitSystem>("original");
  useEffect(() => {
    const saved = window.localStorage.getItem(UNITS_KEY);
    if (saved === "metric" || saved === "us") setUnits(saved);
  }, []);
  function chooseUnits(next: UnitSystem) {
    setUnits(next);
    window.localStorage.setItem(UNITS_KEY, next);
  }

  const [showChecklist, setShowChecklist] = useState(false);
  const [showPhotoPicker, setShowPhotoPicker] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);

  // Cook mode + tap-to-check
  const [cookMode, setCookMode] = useState(false);
  // Set after "Done cooking" on an unrated recipe, to point at the rating question.
  const [askRating, setAskRating] = useState(false);
  const ratingRef = useRef<HTMLDivElement>(null);
  const [checkedIngredients, setCheckedIngredients] = useState<Set<number>>(new Set());
  const [doneSteps, setDoneSteps] = useState<Set<number>>(new Set());

  // Ingredients sent to the grocery list from this page, by row number.
  const [listAdds, setListAdds] = useState<Map<number, "adding" | "added" | "error">>(new Map());
  const [listMessage, setListMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!listMessage) return;
    const timer = setTimeout(() => setListMessage(null), 5000);
    return () => clearTimeout(timer);
  }, [listMessage]);

  // What the two icons beside each ingredient do: shown until it's been read once.
  const [iconHelp, setIconHelp] = useState(false);
  useEffect(() => setIconHelp(!window.localStorage.getItem(ICON_HELP_KEY)), []);
  function hideIconHelp() {
    window.localStorage.setItem(ICON_HELP_KEY, "1");
    setIconHelp(false);
  }

  // Right after a household's very first recipe is saved: what to do with it.
  const [firstSave, setFirstSave] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("saved") !== "1") return;
    window.history.replaceState(null, "", window.location.pathname);
    fetch("/api/onboarding", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((p) => setFirstSave(p?.recipes === 1))
      .catch(() => {});
  }, []);

  // "I'm out" swaps for tonight, by ingredient row. Saved with the recipe for a day so every
  // device in the household shows them; the recipe's own ingredients never change.
  const [swaps, setSwaps] = useState<ActiveSwaps>({});
  const [swapFor, setSwapFor] = useState<number | null>(null);
  const [swapSaveFailed, setSwapSaveFailed] = useState(false);
  // Counts saves in flight, so a refresh from the server never overwrites a newer local change.
  const swapSaves = useRef(0);

  async function updateSwaps(next: ActiveSwaps) {
    setSwaps(next);
    setSwapSaveFailed(false);
    swapSaves.current++;
    try {
      const res = await fetch(`/api/recipes/${params.id}/swaps`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ swaps: next }),
      });
      if (!res.ok) throw new Error("save failed");
    } catch {
      setSwapSaveFailed(true);
    } finally {
      swapSaves.current--;
    }
  }

  // Coming back to this page (say, picking up the phone after choosing a swap on the laptop)
  // checks for swaps made on another device.
  useEffect(() => {
    async function refresh() {
      if (document.visibilityState !== "visible" || swapSaves.current > 0) return;
      const res = await fetch(`/api/recipes/${params.id}`).catch(() => null);
      if (!res?.ok) return;
      const json = await res.json();
      if (swapSaves.current === 0) setSwaps(json.recipe.swaps ?? {});
    }
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [params.id]);

  async function handlePhotoSelected(photo: SelectedPhoto) {
    if (!recipe) return;
    setSavingPhoto(true);
    try {
      const res = await fetch(`/api/recipes/${recipe.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: recipe.title,
          sourceUrl: recipe.sourceUrl,
          imageUrl: photo.url,
          imageAttributionName: photo.attributionName,
          imageAttributionUrl: photo.attributionUrl,
          description: recipe.description,
          servings: recipe.servings,
          prepMinutes: recipe.prepMinutes,
          cookMinutes: recipe.cookMinutes,
          totalMinutes: recipe.totalMinutes,
          category: recipe.category,
          cuisine: recipe.cuisine,
          ingredients: recipe.ingredients,
          instructions: recipe.instructions,
          tags: recipe.tags,
        }),
      });
      if (res.ok) {
        setRecipe({ ...recipe, imageUrl: photo.url, imageAttributionName: photo.attributionName, imageAttributionUrl: photo.attributionUrl });
        setShowPhotoPicker(false);
      }
    } finally {
      setSavingPhoto(false);
    }
  }

  useEffect(() => {
    fetch(`/api/recipes/${params.id}`).then(async (res) => {
      if (!res.ok) { setNotFound(true); return; }
      const json = await res.json();
      setRecipe(json.recipe);
      setSwaps(json.recipe.swaps ?? {});
    });
  }, [params.id]);

  // "Getting started" links straight to the grocery button, which only exists once the recipe has loaded.
  const loaded = recipe !== null;
  useEffect(() => {
    if (loaded && window.location.hash === "#groceries") document.getElementById("groceries")?.scrollIntoView({ block: "center" });
  }, [loaded]);

  async function handleMarkTested() {
    const res = await fetch(`/api/recipes/${params.id}/tested`, { method: "POST" });
    if (res.ok) setRecipe((r) => (r ? { ...r, aiGenerated: false } : r));
    else alert("Couldn't update that. Try again.");
  }

  async function handleDelete() {
    if (!confirm("Delete this recipe? This can't be undone.")) return;
    await fetch(`/api/recipes/${params.id}`, { method: "DELETE" });
    router.push("/recipes");
  }

  async function handleAddToList(i: number, ing: ParsedIngredient) {
    setListAdds((m) => new Map(m).set(i, "adding"));
    try {
      const res = await fetch("/api/grocery-list/add-ingredient", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Include the unit so containers survive: "cans" + "black beans" → "Can of black beans".
        body: JSON.stringify({ ingredient: [ing.unit, ing.item].filter(Boolean).join(" ") || ing.raw }),
      });
      if (!res.ok) throw new Error("add failed");
      const { item, merged } = await res.json();
      setListAdds((m) => new Map(m).set(i, "added"));
      setListMessage(merged ? `"${item.name}" is already on the grocery list.` : `Added "${item.name}" to the grocery list.`);
    } catch {
      setListAdds((m) => new Map(m).set(i, "error"));
      setListMessage("Couldn't add that. Try again.");
    }
  }

  async function handleAddToPlan(e: React.FormEvent) {
    e.preventDefault();
    setPlanStatus(null);
    const res = await fetch("/api/meal-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: planDate, mealType: planMealType, recipeId: params.id, scale }),
    });
    setPlanStatus(res.ok ? "Added to your meal plan." : "Couldn't add that — try again.");
  }

  if (notFound) {
    return <p className="text-ink-light">Recipe not found.</p>;
  }
  if (!recipe) {
    return <p className="text-ink-light">Loading…</p>;
  }

  const totalTime = (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0);
  // Some sites only publish a single combined time (no prep/cook split) — show that instead.
  const displayTotal = totalTime > 0 ? totalTime : recipe.totalMinutes;

  const anyChecked = checkedIngredients.size > 0 || doneSteps.size > 0;
  const scaleLabel = scale === 0.5 ? "½×" : `${scale}×`;
  const meta = [
    recipe.category,
    recipe.cuisine,
    recipe.servings ? `Serves ${formatScaledNumber(recipe.servings * scale)}` : null,
    displayTotal ? `${displayTotal} min` : null,
  ].filter(Boolean);
  // An amount as shown: scaled, and in the chosen units when it can be converted.
  const measure = (quantity: string | null, unit: string | null, item = "") =>
    convertMeasure(quantity, unit, units, scale, item) ?? {
      quantity: quantity ? (scale === 1 ? quantity : scaleQuantityText(quantity, scale)) : null,
      unit,
    };
  const ingredientText = (ing: ParsedIngredient) => {
    const shown = reparsed(ing);
    const m = measure(shown.quantity, shown.unit, shown.item);
    return [m.quantity, m.unit, scaleItemText(shown.item, shown.unit, scale)].filter(Boolean).join(" ");
  };
  const stepText = (step: string) => convertTemperatures(step, units);
  const planDays = Array.from({ length: 14 }, (_, i) => addDays(new Date(), i));

  // Swaps: replacement amounts follow the same scale as the rest of the recipe.
  const partText = (part: SwapPart) => {
    const m = measure(part.quantity, part.unit, part.item);
    return [m.quantity, m.unit, part.item].filter(Boolean).join(" ");
  };
  const swapText = (swap: ActiveSwap) => swap.parts.map(partText).join(" + ");
  const swapCount = Object.keys(swaps).length;
  // A reminder on each step that uses a swapped ingredient (or on the first step when we don't know which).
  const stepNotes: string[][] = recipe.instructions.map(() => []);
  for (const swap of Object.values(swaps)) {
    const note = `${swap.parts.length > 0 ? `Use ${swapText(swap)} instead of ${swap.originalItem}.` : `Leaving out ${swap.originalItem}.`} ${swap.how}`.trim();
    const steps = swap.steps.filter((n) => n < stepNotes.length);
    for (const n of steps.length > 0 ? steps : [0]) stepNotes[n]?.push(note);
  }

  function finishCooking(finished: boolean) {
    setCookMode(false);
    // Dinner's made: the recipe goes back to its original ingredients.
    if (finished) updateSwaps({});
    if (finished && recipe && recipe.rating === null) {
      setAskRating(true);
      setTimeout(() => ratingRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      {cookMode && (
        <CookMode
          title={recipe.title}
          ingredients={recipe.ingredients.map((ing, i) => {
            const swap = swaps[i];
            const text = !swap
              ? ingredientText(ing)
              : swap.parts.length > 0
                ? `${swapText(swap)} (instead of ${swap.originalItem})`
                : `Leave out: ${ingredientText(ing)}`;
            return { text, heading: startsGroup(recipe.ingredients, i) };
          })}
          steps={recipe.instructions.map(stepText)}
          stepNotes={stepNotes}
          checked={checkedIngredients}
          onToggleIngredient={(i) => setCheckedIngredients((s) => toggleIn(s, i))}
          onClose={finishCooking}
        />
      )}

      <div className="flex items-center justify-between gap-2">
        <Link href="/recipes" className="-ml-2 inline-flex min-h-[40px] items-center rounded-full px-2 text-sm font-medium text-ink-light hover:text-ink">
          ← Recipes
        </Link>
        <div className="relative flex items-center gap-2">
          <PinButton recipeId={recipe.id} pinned={recipe.pinned} variant="overlay" />
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="More options"
            aria-expanded={menuOpen}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-lg leading-none text-ink-light shadow-sm hover:text-ink"
          >
            ⋯
          </button>
          {menuOpen && (
            <>
              <button type="button" aria-label="Close menu" className="fixed inset-0 z-10 cursor-default" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 top-11 z-20 w-48 overflow-hidden rounded-2xl border border-linen-300/70 bg-white py-1 text-sm shadow-float">
                <Link href={`/recipes/${recipe.id}/edit`} className="block px-4 py-3 hover:bg-linen-100">Edit recipe</Link>
                {recipe.imageUrl && (
                  <button type="button" onClick={() => { setMenuOpen(false); setShowPhotoPicker(true); }} className="block w-full px-4 py-3 text-left hover:bg-linen-100">
                    Change photo
                  </button>
                )}
                {recipe.sourceUrl && (
                  <a href={recipe.sourceUrl} target="_blank" rel="noreferrer" className="block px-4 py-3 hover:bg-linen-100">
                    View original ↗
                  </a>
                )}
                <button type="button" onClick={() => { setMenuOpen(false); handleDelete(); }} className="block w-full px-4 py-3 text-left text-brick hover:bg-linen-100">
                  Delete recipe
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {recipe.imageUrl ? (
        <div className="mt-2">
          <div className="relative -mx-4 h-64 overflow-hidden bg-linen-200 sm:mx-0 sm:h-96 sm:rounded-3xl">
            <Image src={proxiedImageUrl(recipe.imageUrl)} alt="" fill priority className="object-cover" unoptimized />
          </div>
          {recipe.imageAttributionName && recipe.imageAttributionUrl && (
            <p className="mt-1 text-[10px] text-ink-light">
              Photo by{" "}
              <a href={recipe.imageAttributionUrl} target="_blank" rel="noreferrer" className="underline">
                {recipe.imageAttributionName}
              </a>{" "}
              on Unsplash
            </p>
          )}
          {showPhotoPicker && (
            <div className="relative">
              <PhotoPicker
                initialQuery={recipe.title}
                onSelect={handlePhotoSelected}
                onClose={() => setShowPhotoPicker(false)}
              />
              {savingPhoto && <p className="mt-1 text-xs text-ink-light">Saving…</p>}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-2">
          {!showPhotoPicker && (
            <button
              onClick={() => setShowPhotoPicker(true)}
              className="flex h-28 w-full items-center justify-center rounded-3xl border border-dashed border-linen-400 text-sm font-medium text-ink-light hover:border-ink-light hover:text-ink"
            >
              + Add a photo
            </button>
          )}
          {showPhotoPicker && (
            <div className="relative">
              <PhotoPicker
                initialQuery={recipe.title}
                onSelect={handlePhotoSelected}
                onClose={() => setShowPhotoPicker(false)}
              />
              {savingPhoto && <p className="mt-1 text-xs text-ink-light">Saving…</p>}
            </div>
          )}
        </div>
      )}

      {firstSave && (
        <div className="mt-5 rounded-2xl bg-forest-50 p-4 text-forest-dark" role="status">
          <p className="font-display text-xl">Your first recipe is saved 🎉</p>
          <p className="mt-1 text-sm">Cooking it soon? Put it on a day, or send its ingredients to your grocery list.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => { setShowPlan(true); setFirstSave(false); }} className="btn-secondary !bg-white">Add to plan</button>
            <button type="button" onClick={() => { setShowChecklist(true); setFirstSave(false); }} className="btn-secondary !bg-white">Add to groceries</button>
          </div>
        </div>
      )}
      <h1 className="page-title mt-5 break-words">{recipe.title}</h1>
      {(meta.length > 0 || recipe.rating === 1) && (
        <p className="mt-2 text-sm text-ink-light">
          {recipe.rating === 1 && <span className="font-semibold text-forest">👍 Family favorite{meta.length > 0 ? " · " : ""}</span>}
          {meta.join(" · ")}
        </p>
      )}
      {recipe.description && <p className="mt-3 leading-relaxed text-ink-light">{recipe.description}</p>}
      {recipe.tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {recipe.tags.map((t) => <span key={t} className="tag-pill">{t}</span>)}
        </div>
      )}

      {recipe.aiGenerated && (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-mustard-50 px-4 py-3 text-sm text-ink">
          <span>
            <strong>✨ AI-generated, untested.</strong> Claude wrote this recipe, so check amounts and timings as you cook. Rate it at the bottom once you&apos;ve made it.
          </span>
          <button onClick={handleMarkTested} className="font-semibold text-mustard-dark underline">
            We&apos;ve cooked it
          </button>
        </div>
      )}

      {/* The two things people come here to do */}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:flex">
        <button type="button" onClick={() => setCookMode(true)} className="btn-primary sm:px-8">
          🍳 Start cooking
        </button>
        <button type="button" onClick={() => setShowPlan((s) => !s)} aria-expanded={showPlan} className="btn-secondary sm:px-8">
          {planStatus === "Added to your meal plan." ? "✓ On the plan" : "Add to plan"}
        </button>
      </div>

      {showPlan && (
        <form onSubmit={handleAddToPlan} className="card mt-3 p-4">
          <p className="label">Which day?</p>
          <div className="chip-row">
            {planDays.map((d, i) => {
              const value = format(d, "yyyy-MM-dd");
              return (
                <button key={value} type="button" onClick={() => setPlanDate(value)} className={`chip ${planDate === value ? "chip-on" : ""}`}>
                  {i === 0 ? "Today" : i === 1 ? "Tomorrow" : format(d, "EEE d")}
                </button>
              );
            })}
          </div>
          <p className="label mt-4">Which meal?</p>
          <div className="chip-row">
            {MEAL_TYPES.map((m) => (
              <button key={m} type="button" onClick={() => setPlanMealType(m)} className={`chip ${planMealType === m ? "chip-on" : ""}`}>
                {m}
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="submit" className="btn-primary">
              Add to plan{scale !== 1 ? ` (${scaleLabel})` : ""}
            </button>
            {planStatus && (
              <span className="text-sm text-ink-light" role="status">
                {planStatus} {planStatus.startsWith("Added") && <Link href="/meal-plan" className="font-semibold text-brick">See plan</Link>}
              </span>
            )}
          </div>
          {scale !== 1 && (
            <p className="mt-2 text-xs text-ink-light">Planned at the {scaleLabel} amount you picked under Ingredients.</p>
          )}
        </form>
      )}

      <RecipeNotes recipeId={recipe.id} initialNotes={recipe.notes} />

      <div className="mt-8 grid grid-cols-1 gap-10 sm:grid-cols-5">
        <div className="sm:col-span-2">
          {/* Phone: heading, then both switches on one line. Wider screens, where this
              column is narrow: heading with the amount switch, units full width below. */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="section-title w-full sm:w-auto">Ingredients</h2>
            <div className="flex rounded-full bg-linen-200 p-0.5" role="group" aria-label="Scale the recipe">
              {SCALE_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setScale(opt)}
                  aria-pressed={scale === opt}
                  className={`min-h-[34px] min-w-[40px] rounded-full px-2 text-sm font-semibold transition-colors ${
                    scale === opt ? "bg-white text-ink shadow-sm" : "text-ink-light"
                  }`}
                >
                  {opt === 0.5 ? "½×" : `${opt}×`}
                </button>
              ))}
            </div>
            <div className="flex rounded-full bg-linen-200 p-0.5 sm:w-full" role="group" aria-label="Units">
              {UNIT_SYSTEMS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => chooseUnits(opt.id)}
                  aria-pressed={units === opt.id}
                  className={`min-h-[34px] whitespace-nowrap rounded-full px-3 text-sm font-semibold transition-colors sm:flex-1 ${
                    units === opt.id ? "bg-white text-ink shadow-sm" : "text-ink-light"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          {showChecklist && (
            <GroceryChecklist
              title={`${recipe.title}${scale !== 1 ? ` (${scaleLabel})` : ""}`}
              query={`recipeId=${recipe.id}&scale=${scale}`}
              onClose={() => setShowChecklist(false)}
            />
          )}
          {swapCount > 0 && (
            <div className="mt-3 rounded-2xl bg-mustard-50 px-4 py-3 text-sm text-ink">
              <strong>Cooking with {swapCount === 1 ? "1 swap" : `${swapCount} swaps`}.</strong> Your saved recipe isn&apos;t changed, and
              this goes back to the original when you finish cooking.{" "}
              <button type="button" onClick={() => updateSwaps({})} className="font-semibold text-mustard-dark underline">
                Back to original now
              </button>
              {swapSaveFailed && (
                <span className="mt-1 block text-brick">Couldn&apos;t save that just now, so it may not show on your other devices.</span>
              )}
            </div>
          )}
          {iconHelp && recipe.ingredients.length > 0 && (
            // A passing tip, so it looks like a pop-up: dark, with a pointer to the two icons below it.
            <div role="note" className="relative mt-3 flex items-center gap-x-4 rounded-xl bg-ink py-1 pl-4 pr-1 text-sm text-white shadow-lg">
              <span className="flex items-center gap-1.5"><SwapIcon /> Find a swap</span>
              <span className="flex items-center gap-1.5"><CartIcon /> Add to groceries</span>
              <button
                type="button"
                onClick={hideIconHelp}
                aria-label="Close tip"
                className="ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/70 hover:text-white"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
              <span aria-hidden className="absolute -bottom-1 right-8 h-3 w-3 rotate-45 bg-ink" />
            </div>
          )}
          <ul className="mt-3 text-base">
            {recipe.ingredients.map((ing, i) => {
              const checked = checkedIngredients.has(i);
              const swap = swaps[i];
              const heading = startsGroup(recipe.ingredients, i);
              const added = listAdds.get(i);
              const shown = reparsed(ing);
              const shownMeasure = measure(shown.quantity, shown.unit, shown.item);
              return (
                <Fragment key={i}>
                {heading && <li className="pb-1 pt-5 text-sm font-semibold uppercase tracking-wider text-ink-light first:pt-0">{heading}</li>}
                <li className="flex items-center gap-2 border-b border-linen-300/70">
                  <button
                    type="button"
                    onClick={() => setCheckedIngredients((s) => toggleIn(s, i))}
                    aria-pressed={checked}
                    className={`flex min-w-0 flex-1 items-start gap-3 py-2.5 text-left transition-opacity ${checked ? "opacity-40" : ""}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                        checked ? "border-forest bg-forest text-white" : "border-linen-400 bg-white"
                      }`}
                    >
                      {checked && <CheckIcon />}
                    </span>
                    {swap ? (
                      <span className={checked ? "line-through" : ""}>
                        <span className="font-medium">{swap.parts.length > 0 ? swapText(swap) : "Leave out"}</span>
                        <span className="mt-0.5 block text-xs text-mustard-dark">
                          {swap.parts.length > 0 ? "Instead of " : ""}
                          <span className="line-through">{ingredientText(ing)}</span>
                        </span>
                      </span>
                    ) : (
                    <span className={checked ? "line-through" : ""}>
                      {shownMeasure.quantity && <span className="measure">{shownMeasure.quantity} </span>}
                      {shownMeasure.unit && <span className="measure">{shownMeasure.unit} </span>}
                      {scaleItemText(shown.item, shown.unit, scale)}
                    </span>
                    )}
                  </button>
                  <span className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (!swap) return setSwapFor(i);
                        const next = { ...swaps };
                        delete next[i];
                        updateSwaps(next);
                      }}
                      aria-label={swap ? `Undo the swap and go back to ${ing.item}` : `I'm out of ${ing.item}: find a swap`}
                      className={`peer flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                        swap ? "bg-mustard-50 text-mustard-dark hover:bg-mustard/20" : "bg-linen-200 text-ink-light hover:bg-linen-300 hover:text-ink"
                      }`}
                    >
                      {swap ? <UndoIcon /> : <SwapIcon />}
                    </button>
                    {/* Tooltip: on hover with a mouse, or when reached with the keyboard. */}
                    <span
                      role="tooltip"
                      className="pointer-events-none absolute bottom-full right-0 z-10 mb-1.5 hidden whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium text-white shadow-float peer-focus-visible:block [@media(hover:hover)]:peer-hover:block"
                    >
                      {swap ? "Undo swap: back to the original" : "Out of this? Find a swap"}
                    </span>
                  </span>
                  <span className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => handleAddToList(i, ing)}
                      disabled={added === "adding" || added === "added"}
                      aria-label={added === "added" ? `${ing.item} is on the grocery list` : `Add ${ing.item} to the grocery list`}
                      className={`peer flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                        added === "added"
                          ? "bg-forest-50 text-forest"
                          : added === "error"
                            ? "bg-brick-50 text-brick hover:bg-linen-200"
                            : "bg-linen-200 text-ink-light hover:bg-linen-300 hover:text-ink"
                      } ${added === "adding" ? "animate-pulse" : ""}`}
                    >
                      {added === "added" ? <ListAddedIcon /> : <CartIcon />}
                    </button>
                    <span
                      role="tooltip"
                      className="pointer-events-none absolute bottom-full right-0 z-10 mb-1.5 hidden whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium text-white shadow-float peer-focus-visible:block [@media(hover:hover)]:peer-hover:block"
                    >
                      {added === "added" ? "On the grocery list" : added === "error" ? "Couldn't add it. Try again" : "Add to grocery list"}
                    </span>
                  </span>
                </li>
                </Fragment>
              );
            })}
            {recipe.ingredients.length === 0 && <li className="text-ink-light">No ingredients listed.</li>}
          </ul>
          {recipe.ingredients.length > 0 && (
            <button id="groceries" type="button" onClick={() => setShowChecklist(true)} className="btn-secondary mt-4 w-full scroll-mt-40">
              <CartIcon /> Add all to groceries
            </button>
          )}
          {listMessage && (
            <div className="fixed inset-x-0 bottom-24 z-40 flex justify-center px-4 md:bottom-6">
              <p className="flex items-center gap-4 rounded-full bg-ink px-5 py-3 text-sm text-white shadow-float" role="status">
                {listMessage}
                <Link href="/grocery-list" className="shrink-0 font-semibold underline">See list</Link>
              </p>
            </div>
          )}
          {units !== "original" && (
            <p className="mt-2 text-xs text-ink-light">
              Converted and rounded for the kitchen. Weights stay weights ({units === "us" ? "grams become ounces, not cups" : "ounces become grams"}),
              and spoon measures are left as they are.
              {units === "metric" && " Cups of baking staples like flour, sugar and butter are shown as an approximate weight for a kitchen scale."}
            </p>
          )}
          {scale !== 1 && (
            <p className="mt-2 text-xs text-ink-light">
              Scaled from the original recipe. Items without a clear number (like &ldquo;to taste&rdquo;) are left as they are.
            </p>
          )}
        </div>

        <div className="sm:col-span-3">
          <h2 className="section-title">Steps</h2>
          <ol className="mt-3 space-y-5 text-base leading-relaxed">
            {recipe.instructions.map((step, i) => {
              const done = doneSteps.has(i);
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => setDoneSteps((s) => toggleIn(s, i))}
                    aria-pressed={done}
                    className={`flex w-full gap-3 text-left transition-opacity ${done ? "opacity-40" : ""}`}
                  >
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                        done ? "bg-forest text-white" : "bg-linen-200 text-ink"
                      }`}
                    >
                      {done ? "✓" : i + 1}
                    </span>
                    <span>
                      {stepText(step)}
                      {stepNotes[i].map((note) => (
                        <span key={note} className="mt-2 block rounded-xl bg-mustard-50 px-3 py-2 text-sm leading-snug text-ink">
                          <strong>Swap:</strong> {note}
                        </span>
                      ))}
                    </span>
                  </button>
                </li>
              );
            })}
            {recipe.instructions.length === 0 && <li className="text-ink-light">No steps listed.</li>}
          </ol>
          {anyChecked && (
            <button
              type="button"
              onClick={() => { setCheckedIngredients(new Set()); setDoneSteps(new Set()); }}
              className="mt-4 text-sm font-semibold text-brick"
            >
              Clear checkmarks
            </button>
          )}
        </div>
      </div>

      <RecipeRating
        ref={ratingRef}
        recipeId={recipe.id}
        rating={recipe.rating}
        highlight={askRating && recipe.rating === null}
        onChange={(rating) =>
          setRecipe((r) => (r ? { ...r, rating, aiGenerated: rating === null ? r.aiGenerated : false } : r))
        }
      />

      <ServingSuggestions recipeId={recipe.id} initial={recipe.servingSuggestions} />

      {swapFor !== null && recipe.ingredients[swapFor] && (
        <IngredientSwap
          recipeId={recipe.id}
          index={swapFor}
          ingredient={{
            raw: recipe.ingredients[swapFor].raw,
            item: recipe.ingredients[swapFor].item,
            text: ingredientText(recipe.ingredients[swapFor]),
          }}
          alsoOut={Object.values(swaps).map((s) => s.originalItem)}
          formatPart={partText}
          onPick={(swap) => {
            updateSwaps({ ...swaps, [swapFor]: swap });
            setSwapFor(null);
          }}
          onClose={() => setSwapFor(null)}
        />
      )}
    </div>
  );
}
