"use client";

import { prettyQuantity } from "@/lib/display";
import { useEffect, useRef, useState } from "react";
import { CATEGORIES } from "@/lib/constants";
import { parseIngredientLines } from "@/lib/ingredient-parser";
import { proxiedImageUrl } from "@/lib/image-proxy";
import { PhotoEditor } from "@/components/PhotoEditor";
import { PhotoPicker, type SelectedPhoto } from "@/components/PhotoPicker";

export interface RecipeFormValues {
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
  ingredientsText: string; // one per line
  instructionsText: string; // one per line
  tagsText: string; // comma separated
}

/** So a Save button can sit outside the form, at the top of the page. */
export const RECIPE_FORM_ID = "recipe-form";

export const emptyRecipeForm: RecipeFormValues = {
  title: "",
  sourceUrl: null,
  imageUrl: null,
  imageAttributionName: null,
  imageAttributionUrl: null,
  description: null,
  servings: null,
  prepMinutes: null,
  cookMinutes: null,
  totalMinutes: null,
  category: null,
  cuisine: null,
  ingredientsText: "",
  instructionsText: "",
  tagsText: "",
};

export function RecipeForm({
  initial,
  onSubmit,
  onChange,
  submitLabel,
}: {
  initial: RecipeFormValues;
  onSubmit: (values: RecipeFormValues) => Promise<void>;
  /** Called as things are typed, so an unsaved recipe can be kept. */
  onChange?: (values: RecipeFormValues) => void;
  submitLabel: string;
}) {
  const [values, setValues] = useState<RecipeFormValues>(initial);
  const latestOnChange = useRef(onChange);
  latestOnChange.current = onChange;
  useEffect(() => latestOnChange.current?.(values), [values]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPhotoPicker, setShowPhotoPicker] = useState(false);
  const [showPhotoEditor, setShowPhotoEditor] = useState(false);

  function handlePhotoSelected(photo: SelectedPhoto) {
    set("imageUrl", photo.url);
    set("imageAttributionName", photo.attributionName);
    set("imageAttributionUrl", photo.attributionUrl);
    setShowPhotoPicker(false);
  }

  function set<K extends keyof RecipeFormValues>(key: K, value: RecipeFormValues[K]) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!values.title.trim()) {
      setError("A title is required.");
      return;
    }
    // The link to the original recipe is optional; "site.com/page" is accepted too.
    let sourceUrl = values.sourceUrl?.trim() || null;
    if (sourceUrl) {
      if (!/^https?:\/\//i.test(sourceUrl)) sourceUrl = `https://${sourceUrl}`;
      let ok = false;
      try {
        ok = new URL(sourceUrl).hostname.includes(".") && !/\s/.test(sourceUrl);
      } catch {
        ok = false;
      }
      if (!ok) {
        setError("The link to the original recipe doesn't look like a web address. Fix it or clear the box.");
        return;
      }
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ ...values, sourceUrl });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong saving this recipe.");
    } finally {
      setSaving(false);
    }
  }

  const ingredientPreview = parseIngredientLines(values.ingredientsText);
  const groupCount = new Set(ingredientPreview.map((p) => p.group).filter(Boolean)).size;

  return (
    <form id={RECIPE_FORM_ID} onSubmit={handleSubmit} className="space-y-4 lg:space-y-5">
      <div className="card space-y-5 p-4 sm:p-6">
      <div>
        <label className="label" htmlFor="title">Title</label>
        <input id="title" className="input scroll-mt-32 !text-lg font-medium" placeholder="e.g. Grandma's pancakes" value={values.title} onChange={(e) => set("title", e.target.value)} required />
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-[5fr_6fr]">
        <div>
          <label className="label" htmlFor="ingredients">Ingredients, one per line</label>
          <textarea
            id="ingredients"
            className="input !text-base lg:min-h-[22rem]"
            rows={12}
            placeholder={"2 cups flour\n1 tsp salt\n3 large eggs\n\nFor the frosting:\n1 cup butter\n2 cups powdered sugar"}
            value={values.ingredientsText}
            onChange={(e) => set("ingredientsText", e.target.value)}
          />
          <p className="mt-1 text-xs text-ink-light">
            To split ingredients into parts, put a heading on its own line ending in a colon, like &ldquo;Meatballs:&rdquo;.
          </p>
          {ingredientPreview.length > 0 && (
            <div className="mt-3 rounded-xl bg-linen-100 p-3 text-xs text-ink-light">
              <p className="mb-1 font-semibold">How the app reads it</p>
              <ul className="space-y-0.5">
                {ingredientPreview.slice(0, 4).map((p, i) => (
                  <li key={i}>
                    {p.quantity && <span className="measure">{prettyQuantity(p.quantity)} </span>}
                    {p.unit && <span className="measure">{p.unit} </span>}
                    {p.item}
                  </li>
                ))}
                {ingredientPreview.length > 4 && <li>… {ingredientPreview.length - 4} more</li>}
                {groupCount > 0 && <li>In {groupCount} group{groupCount === 1 ? "" : "s"}</li>}
              </ul>
            </div>
          )}
        </div>
        <div>
          <label className="label" htmlFor="steps">Steps, one per line</label>
          <textarea
            id="steps"
            className="input !text-base lg:min-h-[22rem]"
            rows={12}
            placeholder={"Preheat oven to 350°F.\nWhisk dry ingredients together.\nBake for 25 minutes."}
            value={values.instructionsText}
            onChange={(e) => set("instructionsText", e.target.value)}
          />
        </div>
      </div>
      </div>

      <div className="card space-y-5 p-4 sm:p-6">
      <div>
        <p className="label">Photo</p>
        <div className="flex items-center gap-3">
          {values.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={proxiedImageUrl(values.imageUrl)} alt="" className="h-20 w-20 shrink-0 rounded-xl bg-linen-200 object-cover" />
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => (values.imageUrl && !showPhotoPicker ? setShowPhotoEditor(true) : setShowPhotoPicker((v) => !v))}
              className="btn-secondary"
            >
              {values.imageUrl ? "Edit photo" : "Add a photo"}
            </button>
          </div>
        </div>
        {!onChange && values.imageUrl !== initial.imageUrl && (
          <p className="mt-2 text-sm text-ink-light" role="status">
            {values.imageUrl ? "New photo not saved yet." : "Photo removed, not saved yet."} Press &ldquo;{submitLabel}&rdquo; to keep this change.
          </p>
        )}
        {values.imageAttributionName && values.imageAttributionUrl && (
          <p className="mt-1 text-[10px] text-ink-light">
            Photo by{" "}
            <a href={values.imageAttributionUrl} target="_blank" rel="noreferrer" className="underline">
              {values.imageAttributionName}
            </a>{" "}
            on Unsplash
          </p>
        )}
      </div>

      {showPhotoEditor && values.imageUrl && (
        <PhotoEditor
          imageUrl={values.imageUrl}
          onCropped={async (url) => { set("imageUrl", url); setShowPhotoEditor(false); return null; }}
          onChoose={() => { setShowPhotoEditor(false); setShowPhotoPicker(true); }}
          onRemove={() => {
            set("imageUrl", null); set("imageAttributionName", null); set("imageAttributionUrl", null);
            setShowPhotoEditor(false);
          }}
          onClose={() => setShowPhotoEditor(false)}
        />
      )}
      {showPhotoPicker && (
        <PhotoPicker
          initialQuery={values.title || "recipe"}
          onSelect={handlePhotoSelected}
          onClose={() => setShowPhotoPicker(false)}
        />
      )}

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-6">
        <div>
          <label className="label" htmlFor="servings">Servings</label>
          <input
            id="servings"
            type="number" min={1} className="input"
            value={values.servings ?? ""}
            onChange={(e) => set("servings", e.target.value ? parseInt(e.target.value) : null)}
          />
        </div>
        <div>
          <label className="label" htmlFor="prep">Prep (min)</label>
          <input
            id="prep"
            type="number" min={0} className="input"
            value={values.prepMinutes ?? ""}
            onChange={(e) => set("prepMinutes", e.target.value ? parseInt(e.target.value) : null)}
          />
        </div>
        <div>
          <label className="label" htmlFor="cook">Cook (min)</label>
          <input
            id="cook"
            type="number" min={0} className="input"
            value={values.cookMinutes ?? ""}
            onChange={(e) => set("cookMinutes", e.target.value ? parseInt(e.target.value) : null)}
          />
        </div>
        <div>
          <label className="label" htmlFor="total">Total (min)</label>
          <input
            id="total"
            type="number" min={0} className="input"
            placeholder="If no split"
            value={values.totalMinutes ?? ""}
            onChange={(e) => set("totalMinutes", e.target.value ? parseInt(e.target.value) : null)}
          />
        </div>
        <div>
          <label className="label" htmlFor="category">Category</label>
          <select id="category" className="input" value={values.category ?? ""} onChange={(e) => set("category", e.target.value || null)}>
            <option value="">None</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="cuisine">Cuisine</label>
          <input id="cuisine" className="input" value={values.cuisine ?? ""} onChange={(e) => set("cuisine", e.target.value || null)} />
        </div>
      </div>

      </div>

      <details className="card px-4 sm:px-6">
        <summary className="cursor-pointer py-4 font-medium text-ink">
          More details <span className="text-sm font-normal text-ink-light">· description, tags, original link</span>
        </summary>
        <div className="space-y-5 pb-5 pt-2">
      <div>
        <label className="label" htmlFor="description">Description</label>
        <textarea
          id="description"
          className="input"
          rows={2}
          value={values.description ?? ""}
          onChange={(e) => set("description", e.target.value || null)}
        />
      </div>

      <div>
        <label className="label" htmlFor="tags">Tags (comma separated)</label>
        <input
          id="tags"
          className="input"
          placeholder="weeknight, kid-friendly, freezer-meal"
          value={values.tagsText}
          onChange={(e) => set("tagsText", e.target.value)}
        />
      </div>

      <div>
        <label className="label" htmlFor="sourceUrl">Link to the original recipe (optional)</label>
        <input
          id="sourceUrl"
          className="input"
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          placeholder="https://…"
          value={values.sourceUrl ?? ""}
          onChange={(e) => set("sourceUrl", e.target.value || null)}
        />
        <p className="mt-1 text-xs text-ink-light">Shows as &ldquo;View original&rdquo; on the recipe.</p>
      </div>

        </div>
      </details>

      {error && <p className="text-sm text-danger">{error}</p>}

      <button type="submit" disabled={saving} className="btn-primary w-full sm:w-auto sm:px-8">
        {saving ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}
