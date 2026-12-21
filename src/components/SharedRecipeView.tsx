"use client";

import { Fragment, useState } from "react";
import Image from "next/image";
import { prettyMinutes, prettyQuantity, prettyText } from "@/lib/display";
import { scaleItemText, scaleQuantityText, formatScaledNumber } from "@/lib/scale-quantity";
import { proxiedImageUrl } from "@/lib/image-proxy";
import { RecipeVideo } from "@/components/RecipeVideo";
import { startsGroup, type ParsedIngredient } from "@/lib/ingredient-parser";

interface Props {
  title: string;
  description: string | null;
  imageUrl: string | null;
  imageAttributionName: string | null;
  imageAttributionUrl: string | null;
  category: string | null;
  cuisine: string | null;
  servings: number | null;
  displayTotal: number | null;
  tags: string[];
  ingredients: ParsedIngredient[];
  instructions: string[];
  // Where the recipe came from: a video or a web page. Shown as a button.
  sourceUrl?: string | null;
}

export function SharedRecipeView({
  title,
  description,
  imageUrl,
  imageAttributionName,
  imageAttributionUrl,
  category,
  cuisine,
  servings,
  displayTotal,
  tags,
  ingredients,
  instructions,
  sourceUrl = null,
}: Props) {
  const SCALE_OPTIONS = [0.5, 1, 2];
  const [scale, setScale] = useState(1);

  const meta = [
    category,
    cuisine,
    servings ? `Serves ${formatScaledNumber(servings * scale)}` : null,
    displayTotal ? prettyMinutes(displayTotal) : null,
  ].filter(Boolean);

  return (
    <div>
      {imageUrl && (
        <div className="mt-2">
          <div className="relative -mx-4 h-64 overflow-hidden bg-linen-200 sm:mx-0 sm:h-96 sm:rounded-3xl">
            <Image src={proxiedImageUrl(imageUrl)} alt="" fill priority className="object-cover" unoptimized />
          </div>
          {imageAttributionName && imageAttributionUrl && (
            <p className="mt-1 text-[10px] text-ink-light">
              Photo by{" "}
              <a href={imageAttributionUrl} target="_blank" rel="noreferrer" className="underline">
                {imageAttributionName}
              </a>{" "}
              on Unsplash
            </p>
          )}
        </div>
      )}

      <h1 className="page-title ruled mt-5 break-words">{title}</h1>
      {meta.length > 0 && <p className="mt-2 text-sm text-ink-light">{meta.join(" · ")}</p>}
      {description && <p className="mt-3 leading-relaxed text-ink-light">{description}</p>}
      {tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {tags.map((t) => <span key={t} className="tag-pill">{t}</span>)}
        </div>
      )}

      <div className="sm:max-w-xl">
        <RecipeVideo sourceUrl={sourceUrl} original />
      </div>

      <div className="mt-8 grid grid-cols-1 gap-10 sm:grid-cols-5">
        <div className="sm:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="section-title">Ingredients</h2>
            <div className="flex rounded-lg bg-linen-200 p-0.5" role="group" aria-label="Scale the recipe">
              {SCALE_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setScale(opt)}
                  aria-pressed={scale === opt}
                  className={`min-h-[34px] min-w-[40px] rounded-lg px-2 text-sm font-semibold transition-colors ${
                    scale === opt ? "bg-white text-ink shadow-sm" : "text-ink-light"
                  }`}
                >
                  {opt === 0.5 ? "½×" : `${opt}×`}
                </button>
              ))}
            </div>
          </div>
          <ul className="mt-3">
            {ingredients.map((ing, i) => {
              const heading = startsGroup(ingredients, i);
              return (
                <Fragment key={i}>
                  {heading && <li className="pb-1 pt-5 text-sm font-semibold text-ink-light first:pt-0">{heading}</li>}
                  <li className="border-b border-linen-300 py-2.5">
                    {ing.quantity && (
                      <span className="measure">{prettyQuantity(scale === 1 ? ing.quantity : scaleQuantityText(ing.quantity, scale))} </span>
                    )}
                    {ing.unit && <span className="measure">{ing.unit} </span>}
                    {prettyText(scaleItemText(ing.item, ing.unit, scale))}
                  </li>
                </Fragment>
              );
            })}
            {ingredients.length === 0 && <li className="text-ink-light">No ingredients listed.</li>}
          </ul>
        </div>

        <div className="sm:col-span-3">
          <h2 className="section-title">Steps</h2>
          <ol className="mt-3 space-y-5 leading-relaxed">
            {instructions.map((step, i) => (
              <li key={i} className="flex gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-linen-200 text-xs font-semibold text-ink">{i + 1}</span>
                <span>{prettyText(step)}</span>
              </li>
            ))}
            {instructions.length === 0 && <li className="text-ink-light">No steps listed.</li>}
          </ol>
        </div>
      </div>
    </div>
  );
}
