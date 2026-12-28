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
import { ingredientsByStep } from "@/lib/step-ingredients";
import { startsGroup, type ParsedIngredient } from "@/lib/ingredient-parser";
import { PhotoEditor } from "@/components/PhotoEditor";
import { PhotoPicker, type SelectedPhoto } from "@/components/PhotoPicker";
import { proxiedImageUrl } from "@/lib/image-proxy";
import { RecipeVideo } from "@/components/RecipeVideo";
import { ShareRecipe } from "@/components/ShareRecipe";
import { RecipeNotes } from "@/components/RecipeNotes";
import { CookingLog } from "@/components/CookingLog";
import { HeartButton } from "@/components/HeartButton";
import { RecipeRating, type Rating } from "@/components/RecipeRating";
import { ServingSuggestions } from "@/components/ServingSuggestions";
import type { ServingSuggestion } from "@/lib/serving-suggestions";
import { IngredientSwap } from "@/components/IngredientSwap";
import type { ActiveSwap, ActiveSwaps, SwapPart } from "@/lib/recipe-swaps";
import { Icon } from "@/components/Icon";
import { prettyMinutes, prettyQuantity, prettyText, shortUnit } from "@/lib/display";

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
const ROW_TIP_KEY = "recipe-box-ingredient-tip-seen";

// "1 hr 15 min" with the numbers standing out, like the figures on a recipe card.
function Fact({ text }: { text: string }) {
  return (
    <span>
      {text.split(/([\d½⅓⅔¼¾⅛⅜⅝⅞]+)/).map((t, i) =>
        i % 2 ? <b key={i} className="font-display text-lg text-ink">{t}</b> : <Fragment key={i}>{t}</Fragment>
      )}
    </span>
  );
}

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
  const [showShare, setShowShare] = useState(false);
  const [showPhotoPicker, setShowPhotoPicker] = useState(false);
  const [showPhotoEditor, setShowPhotoEditor] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);

  // Cook mode + tap-to-check
  const [cookMode, setCookMode] = useState(false);
  // Set after "Done cooking" on an unrated recipe, to point at the rating question.
  const [askRating, setAskRating] = useState(false);
  const ratingRef = useRef<HTMLDivElement>(null);
  // Set by "Done cooking", so the cooking log asks about this cook.
  const [askCooked, setAskCooked] = useState(false);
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

  // Tapping an ingredient opens its options (swap, groceries). A small caption says so until it's been done once.
  const [openRow, setOpenRow] = useState<number | null>(null);
  const [rowTip, setRowTip] = useState(false);
  useEffect(() => setRowTip(!window.localStorage.getItem(ROW_TIP_KEY)), []);
  function hideRowTip() {
    window.localStorage.setItem(ROW_TIP_KEY, "1");
    setRowTip(false);
  }

  // Long descriptions show two lines with a "More" button, which only appears when something is hidden.
  const [fullText, setFullText] = useState(false);
  const [textCut, setTextCut] = useState(false);
  const descriptionRef = useRef<HTMLParagraphElement>(null);

  // On a computer the buttons sit under the title; once they scroll away, the bar at the bottom takes over.
  const [buttonsInView, setButtonsInView] = useState(true);
  const buttonsRef = useRef<HTMLDivElement>(null);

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

  // Saves a new photo, a new crop, or no photo. Returns a message if it couldn't, or null when saved.
  async function savePhoto(photo: Omit<SelectedPhoto, "url"> & { url: string | null }): Promise<string | null> {
    if (!recipe) return null;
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
      if (!res.ok) return "Couldn't save the photo. Try again.";
      setRecipe({ ...recipe, imageUrl: photo.url, imageAttributionName: photo.attributionName, imageAttributionUrl: photo.attributionUrl });
      setShowPhotoPicker(false);
      setShowPhotoEditor(false);
      return null;
    } catch {
      return "Couldn't save the photo. Check your connection and try again.";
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

  useEffect(() => {
    if (!loaded) return;
    // "Start cooking" on Today opens the recipe straight in cook mode.
    if (new URLSearchParams(window.location.search).get("cook") === "1") {
      window.history.replaceState(null, "", window.location.pathname);
      setCookMode(true);
    }
    const text = descriptionRef.current;
    if (text) setTextCut(text.scrollHeight > text.clientHeight + 2);
    if (!buttonsRef.current) return;
    const watcher = new IntersectionObserver(([e]) => setButtonsInView(e.isIntersecting));
    watcher.observe(buttonsRef.current);
    return () => watcher.disconnect();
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
    return (
      <p className="text-ink-light">
        Recipe not found. <Link href="/recipes" className="font-semibold text-brand-ink">All recipes</Link>
      </p>
    );
  }
  if (!recipe) {
    return <p className="text-ink-light">Loading…</p>;
  }

  const totalTime = (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0);
  // Some sites only publish a single combined time (no prep/cook split) — show that instead.
  const displayTotal = totalTime > 0 ? totalTime : recipe.totalMinutes;

  const anyChecked = checkedIngredients.size > 0 || doneSteps.size > 0;
  const scaleLabel = scale === 0.5 ? "½×" : `${scale}×`;
  const facts = [
    displayTotal ? prettyMinutes(displayTotal) : null,
    recipe.servings ? `${prettyText(formatScaledNumber(recipe.servings * scale))} servings` : null,
    recipe.cuisine ?? recipe.category,
  ].filter((f): f is string => Boolean(f));
  const onPlan = planStatus === "Added to your meal plan.";
  const hasAmounts = recipe.ingredients.some((ing) => reparsed(ing).quantity);
  const withFractions = <T extends { quantity: string | null }>(m: T): T => ({ ...m, quantity: m.quantity && prettyQuantity(m.quantity) });
  // An amount as shown: scaled, and in the chosen units when it can be converted.
  const measure = (quantity: string | null, unit: string | null, item = "") =>
    withFractions(
      convertMeasure(quantity, unit, units, scale, item) ?? {
        quantity: quantity ? (scale === 1 ? quantity : scaleQuantityText(quantity, scale)) : null,
        unit,
      }
    );
  const ingredientText = (ing: ParsedIngredient) => {
    const shown = reparsed(ing);
    const m = measure(shown.quantity, shown.unit, shown.item);
    return [m.quantity, m.unit, prettyText(scaleItemText(shown.item, shown.unit, scale))].filter(Boolean).join(" ");
  };
  const stepText = (step: string) => prettyText(convertTemperatures(step, units));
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

  // What to have ready at each step of cook mode.
  const { firstUse, usedAgain } = ingredientsByStep(
    recipe.ingredients.map((ing) => ({ item: reparsed(ing).item, group: ing.group })),
    recipe.instructions,
  );
  const stepIngredients = firstUse.map((used, n) => {
    return used
      .filter((i) => !(swaps[i] && stepNotes[n].length > 0)) // a swap has its own note on the step
      .map((i) => {
        const shown = reparsed(recipe.ingredients[i]);
        const m = measure(shown.quantity, shown.unit, shown.item);
        const amount = [m.quantity, m.unit && shortUnit(m.unit)].filter(Boolean).join(" ");
        return {
          amount,
          name: prettyText(scaleItemText(shown.item, shown.unit, scale)),
          note: amount && usedAgain.has(i) ? "in total, used again later" : "",
        };
      });
  });

  function finishCooking(finished: boolean) {
    setCookMode(false);
    // Dinner's made: the recipe goes back to its original ingredients.
    if (finished) updateSwaps({});
    if (finished) setAskCooked(true);
    if (finished && recipe && recipe.rating === null) {
      setAskRating(true);
      setTimeout(() => ratingRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
    }
  }

  return (
    <div className="mx-auto max-w-2xl lg:max-w-none">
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
          stepIngredients={stepIngredients}
          checked={checkedIngredients}
          onToggleIngredient={(i) => setCheckedIngredients((s) => toggleIn(s, i))}
          onClose={finishCooking}
        />
      )}


      {/* Phone: one column. Computer: the card on the left, the steps beside it. */}
      <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-8">
        <div className="relative flow-root lg:col-span-5">
          <div className={`flex items-center justify-between gap-2 ${recipe.imageUrl ? "absolute inset-x-0 top-0 z-10 -mx-1 -mt-2 sm:mx-3 sm:mt-3" : "mb-2"}`}>
            <Link href="/recipes" className="inline-flex h-9 items-center rounded-lg bg-white px-3 text-sm font-medium text-ink shadow-sm hover:text-ink-light">
              ← Recipes
            </Link>
            <div className="relative flex items-center gap-2">
              <HeartButton
                recipeId={recipe.id}
                title={recipe.title}
                favorite={recipe.rating === 1}
                onChange={(fav) => setRecipe((r) => (r ? { ...r, rating: fav ? 1 : null } : r))}
              />
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-label="More options"
                aria-expanded={menuOpen}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-lg leading-none text-ink-light shadow-sm hover:text-ink"
              >
                ⋯
              </button>
              {menuOpen && (
                <>
                  <button type="button" aria-label="Close menu" className="fixed inset-0 z-10 cursor-default" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 top-11 z-20 w-48 overflow-hidden rounded-2xl border border-linen-300/70 bg-white py-1 text-sm shadow-float">
                    <button type="button" onClick={() => { setMenuOpen(false); setShowShare(true); }} className="block w-full px-4 py-3 text-left hover:bg-linen-100">
                      Share recipe
                    </button>
                    <Link href={`/recipes/${recipe.id}/edit`} className="block px-4 py-3 hover:bg-linen-100">Edit recipe</Link>
                    {recipe.imageUrl && (
                      <button type="button" onClick={() => { setMenuOpen(false); setShowPhotoPicker(false); setShowPhotoEditor(true); }} className="block w-full px-4 py-3 text-left hover:bg-linen-100">
                        Edit photo
                      </button>
                    )}
                    {recipe.sourceUrl && (
                      <a href={recipe.sourceUrl} target="_blank" rel="noreferrer" className="block px-4 py-3 hover:bg-linen-100">
                        View original ↗
                      </a>
                    )}
                    <button type="button" onClick={() => { setMenuOpen(false); handleDelete(); }} className="block w-full px-4 py-3 text-left text-danger hover:bg-linen-100">
                      Delete recipe
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {recipe.imageUrl ? (
            <div className="relative -mx-4 -mt-5 h-72 overflow-hidden bg-linen-200 sm:mx-0 sm:mt-0 sm:h-96 sm:rounded-2xl lg:h-80">
              <Image src={proxiedImageUrl(recipe.imageUrl)} alt="" fill priority className="object-cover" unoptimized />
            </div>
          ) : (
            !showPhotoPicker && (
              <button
                onClick={() => setShowPhotoPicker(true)}
                className="flex h-24 w-full items-center justify-center rounded-2xl border border-dashed border-linen-400 text-sm font-medium text-ink-light hover:border-ink-light hover:text-ink"
              >
                + Add a photo
              </button>
            )
          )}

          <section className={`card relative p-5 ${recipe.imageUrl && !showPhotoPicker ? "-mx-1 -mt-10 sm:mx-4" : "mt-3"}`}>
          {showPhotoPicker && (
            <div className="relative mb-5">
              <PhotoPicker initialQuery={recipe.title} onSelect={async (photo) => { const problem = await savePhoto(photo); if (problem) alert(problem); }} onClose={() => setShowPhotoPicker(false)} />
              {savingPhoto && <p className="mt-1 text-xs text-ink-light">Saving…</p>}
            </div>
          )}
          {firstSave && (
            <div className="mb-4 rounded-2xl bg-forest-50 p-4 text-forest-dark" role="status">
              <p className="font-display text-xl">Your first recipe is saved</p>
              <p className="mt-1 text-sm">Cooking it soon? Put it on a day, or send its ingredients to your grocery list.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => { setShowPlan(true); setFirstSave(false); }} className="btn-secondary !bg-white">Add to plan</button>
                <button type="button" onClick={() => { setShowChecklist(true); setFirstSave(false); }} className="btn-secondary !bg-white">Add to groceries</button>
              </div>
            </div>
          )}
            <h1 className="page-title ruled break-words !text-[1.875rem]">{recipe.title}</h1>
            {(facts.length > 0 || recipe.rating === 1) && (
              <p className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm text-ink-light">
                {facts.map((f) => <Fact key={f} text={f} />)}
                {recipe.rating === 1 && <span><Icon name="heart" size={14} filled className="-mt-0.5 mr-1 inline text-brand" />Family favorite</span>}
              </p>
            )}
            {recipe.description && (
              <div className="mt-3 text-[15px] leading-relaxed text-ink-light">
                <p ref={descriptionRef} className={fullText ? "" : "line-clamp-2"}>{recipe.description}</p>
                {textCut && (
                  <button type="button" onClick={() => setFullText((f) => !f)} aria-expanded={fullText} className="py-1 font-semibold text-brand-ink">
                    {fullText ? "Less" : "More"}
                  </button>
                )}
              </div>
            )}
          {recipe.aiGenerated && (
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-mustard-50 px-4 py-3 text-sm text-ink">
              <span>
                <strong>AI-generated, untested.</strong> Claude wrote this recipe, so check amounts and timings as you cook. Rate it at the bottom once you&apos;ve made it.
              </span>
              <button onClick={handleMarkTested} className="font-semibold text-mustard-dark underline">
                We&apos;ve cooked it
              </button>
            </div>
          )}

            <div ref={buttonsRef} className="mt-5 hidden flex-wrap gap-2 md:flex">
              <button type="button" onClick={() => setCookMode(true)} className="btn-primary flex-1 whitespace-nowrap">
                <Icon name="pot" size={18} /> Start cooking
              </button>
              <button type="button" onClick={() => setShowPlan(true)} className="btn-secondary whitespace-nowrap">
                <Icon name={onPlan ? "check" : "plan"} size={18} /> {onPlan ? "On the plan" : "Add to plan"}
              </button>
            </div>

            <RecipeVideo sourceUrl={recipe.sourceUrl} original />

            <RecipeNotes recipeId={recipe.id} initialNotes={recipe.notes} />

            <h2 className="section-title mt-6">Ingredients</h2>
            <div className="mb-1 mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex rounded-lg bg-linen-200 p-0.5" role="group" aria-label="Scale the recipe">
                {SCALE_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setScale(opt)}
                    aria-pressed={scale === opt}
                    className={`min-h-[34px] min-w-[38px] rounded-lg px-2 text-sm font-semibold transition-colors ${
                      scale === opt ? "bg-white text-ink shadow-sm" : "text-ink-light"
                    }`}
                  >
                    {opt === 0.5 ? "½×" : `${opt}×`}
                  </button>
                ))}
              </div>
              <div className="flex rounded-lg bg-linen-200 p-0.5" role="group" aria-label="Units">
                {UNIT_SYSTEMS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => chooseUnits(opt.id)}
                    aria-pressed={units === opt.id}
                    className={`min-h-[34px] whitespace-nowrap rounded-lg px-2.5 text-sm font-semibold transition-colors ${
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
                  <span className="mt-1 block text-danger">Couldn&apos;t save that just now, so it may not show on your other devices.</span>
                )}
              </div>
            )}
            {rowTip && recipe.ingredients.length > 0 && (
              <button type="button" onClick={hideRowTip} aria-label="Tip: tap an ingredient for a swap or your grocery list. Tap to close." className="flex min-h-[36px] items-center gap-2 text-xs text-ink-light hover:text-ink">
                Tap an ingredient to swap it or add it to groceries
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            )}
            <ul className="mt-1 text-base">
              {recipe.ingredients.map((ing, i) => {
                const checked = checkedIngredients.has(i);
                const swap = swaps[i];
                const heading = startsGroup(recipe.ingredients, i);
                const added = listAdds.get(i);
                const shown = reparsed(ing);
                const amount = measure(shown.quantity, shown.unit, shown.item);
                const open = openRow === i;
                return (
                  <Fragment key={i}>
                    {heading && <li className="pb-1 pt-5 text-sm font-semibold text-ink-light">{heading}</li>}
                    <li className="border-b border-linen-300">
                      <div className={`flex items-start transition-opacity ${checked ? "opacity-40" : ""}`}>
                        <button
                          type="button"
                          onClick={() => setCheckedIngredients((s) => toggleIn(s, i))}
                          aria-pressed={checked}
                          aria-label={`Got ${shown.item}`}
                          className="-ml-2 flex min-h-[46px] w-10 shrink-0 items-center justify-center"
                        >
                          <span className={`flex h-5 w-5 items-center justify-center rounded-md border ${checked ? "border-forest bg-forest text-white" : "border-linen-400 bg-white"}`}>
                            {checked && <CheckIcon />}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => { setOpenRow(open ? null : i); if (rowTip) hideRowTip(); }}
                          aria-expanded={open}
                          className={`flex min-h-[46px] min-w-0 flex-1 items-baseline gap-2 py-2.5 pl-1 text-left leading-snug ${checked ? "line-through" : ""}`}
                        >
                          {swap ? (
                            <span className="min-w-0 flex-1">
                              <span className="font-medium">{swap.parts.length > 0 ? swapText(swap) : "Leave out"}</span>
                              <span className="mt-0.5 block text-xs text-mustard-dark">
                                {swap.parts.length > 0 ? "Instead of " : ""}
                                <span className="line-through">{ingredientText(ing)}</span>
                              </span>
                            </span>
                          ) : (
                            <>
                              {hasAmounts && (
                                <span className="w-[4.5rem] shrink-0 text-sm text-ink-light">
                                  {amount.quantity && <b className="font-display text-lg leading-none text-ink">{amount.quantity}</b>}
                                  {amount.unit && ` ${shortUnit(amount.unit)}`}
                                </span>
                              )}
                              <span className="min-w-0 flex-1 break-words">{prettyText(scaleItemText(shown.item, shown.unit, scale))}</span>
                            </>
                          )}
                          {added === "added" ? (
                            <span className="shrink-0 self-center text-forest" title="On the grocery list"><ListAddedIcon /></span>
                          ) : (
                            <svg viewBox="0 0 24 24" className={`h-4 w-4 shrink-0 self-center text-linen-400 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                              <path d="M6 9l6 6 6-6" />
                            </svg>
                          )}
                        </button>
                      </div>
                      {open && (
                        <div className="flex flex-wrap gap-1.5 pb-3 pl-9">
                          <button
                            type="button"
                            onClick={() => {
                              if (!swap) return setSwapFor(i);
                              const next = { ...swaps };
                              delete next[i];
                              updateSwaps(next);
                            }}
                            className="btn-secondary !min-h-[40px] !gap-1.5 !px-2.5"
                          >
                            {swap ? <UndoIcon /> : <SwapIcon />} {swap ? "Undo swap" : "Find a swap"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddToList(i, ing)}
                            disabled={added === "adding" || added === "added"}
                            className={`btn-secondary !min-h-[40px] !gap-1.5 !px-2.5 ${added === "added" ? "!bg-forest-50 !text-forest !opacity-100" : ""}`}
                          >
                            {added === "added" ? <ListAddedIcon /> : <Icon name="list" size={17} />}
                            {added === "added" ? "On the list" : added === "adding" ? "Adding…" : "Add to groceries"}
                          </button>
                        </div>
                      )}
                    </li>
                  </Fragment>
                );
              })}
              {recipe.ingredients.length === 0 && <li className="text-ink-light">No ingredients listed.</li>}
            </ul>
            {recipe.ingredients.length > 0 && (
              <button id="groceries" type="button" onClick={() => setShowChecklist(true)} className="btn-secondary mt-4 w-full scroll-mt-40">
                <Icon name="list" size={17} /> Add all to groceries
              </button>
            )}
            {listMessage && (
              <div className="fixed inset-x-0 bottom-24 z-40 flex justify-center px-4 md:bottom-6">
                <p className="flex items-center gap-4 rounded-lg bg-ink px-5 py-3 text-sm text-white shadow-float" role="status">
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
            {recipe.tags.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-1.5">
                {recipe.tags.map((t) => <span key={t} className="tag-pill">{t}</span>)}
              </div>
            )}
          </section>
          {recipe.imageAttributionName && recipe.imageAttributionUrl && (
            <p className="mt-1 text-[10px] text-ink-light">
              Photo by{" "}
              <a href={recipe.imageAttributionUrl} target="_blank" rel="noreferrer" className="underline">
                {recipe.imageAttributionName}
              </a>{" "}
              on Unsplash
            </p>
          )}
        </div>

        <div className="-mx-1 mt-5 sm:mx-4 lg:col-span-7 lg:mx-0 lg:mt-0">
          <section className="card p-5 lg:p-7">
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
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold ${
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
                className="mt-4 text-sm font-semibold text-brand-ink"
              >
                Clear checkmarks
              </button>
            )}
          </section>
          <CookingLog
            recipeId={recipe.id}
            asking={askCooked}
            onAsked={() => setAskCooked(false)}
            onLogged={() => setRecipe((r) => (r ? { ...r, aiGenerated: false } : r))}
          />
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

        </div>
      </div>

      {showPhotoEditor && recipe.imageUrl && (
        <PhotoEditor
          imageUrl={recipe.imageUrl}
          onCropped={(url) => savePhoto({ url, attributionName: recipe.imageAttributionName, attributionUrl: recipe.imageAttributionUrl })}
          onChoose={() => { setShowPhotoEditor(false); setShowPhotoPicker(true); window.scrollTo({ top: 0, behavior: "smooth" }); }}
          onRemove={async () => {
            if (!confirm("Remove this photo? You can add another one any time.")) return;
            const problem = await savePhoto({ url: null, attributionName: null, attributionUrl: null });
            if (problem) alert(problem);
          }}
          onClose={() => setShowPhotoEditor(false)}
        />
      )}

      {showShare && <ShareRecipe recipeId={recipe.id} title={recipe.title} onClose={() => setShowShare(false)} />}

      {showPlan && (
        <div className="sheet-backdrop" onClick={() => setShowPlan(false)}>
          <form onSubmit={handleAddToPlan} className="sheet overflow-y-auto" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Add to plan">
            <div className="ruled mb-4 flex items-baseline justify-between">
              <h2 className="section-title">Add to plan</h2>
              <button type="button" onClick={() => setShowPlan(false)} className="py-1 text-sm font-medium text-ink-light">{onPlan ? "Done" : "Cancel"}</button>
            </div>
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
                  {planStatus} {planStatus.startsWith("Added") && <Link href="/meal-plan" className="font-semibold text-brand-ink">See plan</Link>}
                </span>
              )}
            </div>
            {scale !== 1 && (
              <p className="mt-2 text-xs text-ink-light">Planned at the {scaleLabel} amount you picked under Ingredients.</p>
            )}
          </form>
        </div>
      )}

      {/* Always in reach: on phones this takes the place of the tab bar. */}
      <div
        className={`cook-bar fixed inset-x-0 bottom-0 z-40 border-t border-linen-300 bg-white/95 backdrop-blur ${buttonsInView ? "md:hidden" : ""}`}
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="mx-auto flex max-w-2xl gap-2 px-4 py-2.5">
          <button type="button" onClick={() => setCookMode(true)} className="btn-primary flex-1">
            <Icon name="pot" size={18} /> Start cooking
          </button>
          <button type="button" onClick={() => setShowPlan(true)} aria-label={onPlan ? "On the plan" : "Add to plan"} title="Add to plan" className={`btn-secondary w-14 !px-0 ${onPlan ? "!bg-forest-50 !text-forest" : ""}`}>
            <Icon name={onPlan ? "check" : "plan"} size={21} />
          </button>
          <button type="button" onClick={() => setShowChecklist(true)} aria-label="Add all to groceries" title="Add all to groceries" className="btn-secondary w-14 !px-0">
            <Icon name="list" size={21} />
          </button>
        </div>
      </div>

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
