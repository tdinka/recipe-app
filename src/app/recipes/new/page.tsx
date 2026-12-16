"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { RecipeForm, RECIPE_FORM_ID, emptyRecipeForm, type RecipeFormValues } from "@/components/RecipeForm";
import { FindOriginal } from "@/components/FindOriginal";
import type { OriginalMatch } from "@/lib/find-original";
import type { ExtractedRecipe } from "@/lib/recipe-extractor";
import { ingredientsToText, parseIngredientLines } from "@/lib/ingredient-parser";
import { IDEA_DRAFT_KEY } from "@/lib/constants";
import type { RecipeIdea } from "@/lib/recipe-ideas";
import { Icon } from "@/components/Icon";

type Mode = "choose" | "url" | "image" | "text" | "manual" | "idea" | "review";

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Couldn't read that file."));
    reader.readAsDataURL(file);
  });
}

function httpLinkOrNull(link: string | null): string | null {
  if (!link) return null;
  try {
    return ["http:", "https:"].includes(new URL(link).protocol) ? link : null;
  } catch {
    return null;
  }
}

function isSocialLink(link: string) {
  try {
    return /(^|\.)(instagram\.com|tiktok\.com)$/i.test(new URL(link).hostname);
  } catch {
    return false;
  }
}

/** TikTok links name the creator ("tiktok.com/@someone/video/1"); Instagram's don't. */
function creatorInLink(link: string | null) {
  return link?.match(/tiktok\.com\/@([\w.]+)/i)?.[1] ?? "";
}

/** True when the page is inside the Recipe Box iPhone app and the app took the link. */
function askAppToReadPost(link: string) {
  const bridge = (window as unknown as {
    webkit?: { messageHandlers?: { recipeBox?: { postMessage: (message: unknown) => void } } };
  }).webkit?.messageHandlers?.recipeBox;
  if (!bridge) return false;
  bridge.postMessage({ type: "readPost", url: link });
  return true;
}

// A recipe that was typed or imported but not saved yet, kept on this device for a week.
interface Draft { values: RecipeFormValues; aiGenerated: boolean; mode: "manual" | "review"; savedAt: number }
const DRAFT_DAYS = 7;

function readDraft(key: string): Draft | null {
  try {
    const draft: Draft | null = JSON.parse(window.localStorage.getItem(key) ?? "null");
    return draft && Date.now() - draft.savedAt < DRAFT_DAYS * 86_400_000 ? draft : null;
  } catch {
    return null;
  }
}

export default function NewRecipePage() {
  const router = useRouter();
  // Per household, so another account on the same device never sees it.
  const { data: session } = useSession();
  const draftKey = session?.user?.householdId ? `recipe-box-draft:${session.user.householdId}` : null;
  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => { if (draftKey) setDraft(readDraft(draftKey)); }, [draftKey]);

  function keepDraft(values: RecipeFormValues) {
    if (!draftKey || (mode !== "manual" && mode !== "review")) return;
    if (!values.title.trim() && !values.ingredientsText.trim() && !values.instructionsText.trim()) return;
    try {
      const next: Draft = { values, aiGenerated, mode, savedAt: Date.now() };
      window.localStorage.setItem(draftKey, JSON.stringify(next));
    } catch {
      // Storage full or switched off: the form still works, it just isn't kept.
    }
  }
  function dropDraft() {
    if (draftKey) window.localStorage.removeItem(draftKey);
    setDraft(null);
  }

  const [mode, setMode] = useState<Mode>("choose");

  const [smart, setSmart] = useState("");
  const [smartHint, setSmartHint] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [urlImporting, setUrlImporting] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  // What a page without a readable recipe did give us (its title and picture).
  const [partial, setPartial] = useState<ExtractedRecipe | null>(null);

  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageImporting, setImageImporting] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [pastedText, setPastedText] = useState("");
  const [textImporting, setTextImporting] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);
  // The post a recipe came from, when it was sent here by the Add to Recipe Box shortcut.
  const [sharedSource, setSharedSource] = useState<string | null>(null);
  // The post's picture, when the share-menu app sent one along.
  const [sharedImage, setSharedImage] = useState<string | null>(null);
  const sharedImportStarted = useRef(false);
  // A caption with no recipe in it (or no steps), so the written version can be looked up.
  const [lookup, setLookup] = useState<{ caption: string; creator: string; image: string | null; hasRecipe: boolean } | null>(null);
  // Changes when a different recipe replaces the one in the review form.
  const [formKey, setFormKey] = useState(0);

  const [formValues, setFormValues] = useState<RecipeFormValues | null>(null);

  // An AI idea from "What can I make?" being written out in full.
  const [idea, setIdea] = useState<RecipeIdea | null>(null);
  const [ideaError, setIdeaError] = useState<string | null>(null);
  // The web idea being imported, so a blocked import can fall back to a Claude-written version.
  const [webIdea, setWebIdea] = useState<RecipeIdea | null>(null);
  const [aiGenerated, setAiGenerated] = useState(false);

    function populateForm(recipe: ExtractedRecipe | {
    title: string; sourceUrl: string | null; imageUrl: string | null; description: string | null;
    servings: number | null; prepMinutes: number | null; cookMinutes: number | null; totalMinutes: number | null;
    category: string | null; cuisine: string | null; tags?: string[];
    ingredients: { raw: string; group?: string | null }[]; instructions: string[];
  }) {
    setFormValues({
      title: recipe.title,
      sourceUrl: recipe.sourceUrl,
      imageUrl: recipe.imageUrl,
      imageAttributionName: null,
      imageAttributionUrl: null,
      description: recipe.description,
      servings: recipe.servings,
      prepMinutes: recipe.prepMinutes,
      cookMinutes: recipe.cookMinutes,
      totalMinutes: recipe.totalMinutes,
      category: recipe.category,
      cuisine: recipe.cuisine,
      ingredientsText: ingredientsToText(recipe.ingredients),
      instructionsText: recipe.instructions.join("\n"),
      tagsText: (recipe.tags ?? []).join(", "),
    });
    setMode("review");
  }

  // The one box on the first screen: a link is fetched, anything else is read as recipe text.
  function handleSmartSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = smart.trim();
    if (!value) return;
    const link = /^https?:\/\/\S+$/i.test(value)
      ? value
      : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(value)
        ? `https://${value}`
        : null;
    if (link) {
      setUrl(link);
      setMode("url");
      importUrl(link);
      return;
    }
    if (value.length < 40) {
      setSmartHint("That's too short to be a recipe. Paste the full link, or the recipe's ingredients and steps.");
      return;
    }
    setPastedText(value);
    setMode("text");
    importText(value, null);
  }

  async function handleImportUrl(e: React.FormEvent) {
    e.preventDefault();
    if (!url.trim()) return;
    importUrl(url);
  }

  async function importUrl(url: string) {
    setUrlImporting(true);
    setUrlError(null);
    setPartial(null);
    // Inside the iPhone app, Instagram and TikTok links are read by the phone
    // (the server is refused). The app then reopens this page with the caption.
    if (isSocialLink(url) && askAppToReadPost(url)) {
      // The app shows its own progress; clear ours in case it gives up.
      setTimeout(() => setUrlImporting(false), 4000);
      return;
    }
    try {
      const res = await fetch("/api/recipes/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const json = await res.json();
      if (!res.ok) {
        setUrlError(json.error ?? "Couldn't import that recipe.");
        return;
      }
      const recipe = json.recipe as ExtractedRecipe;
      if (recipe.ingredients.length === 0 && recipe.instructions.length === 0) {
        setPartial(recipe);
        setUrlError("We couldn't find a recipe on that page, but you can still save it.");
        return;
      }
      populateForm(recipe);
    } catch {
      setUrlError("Couldn't import that recipe. Check the link and try again.");
    } finally {
      setUrlImporting(false);
    }
  }

  async function handleImageSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageError(null);

    if (file.size > 8 * 1024 * 1024) {
      setImageError("That image is a bit large — try a screenshot under ~6MB.");
      return;
    }

    const dataUrl = await fileToDataUrl(file);
    setImagePreview(dataUrl);
  }

  async function handleImportImage() {
    if (!imagePreview) return;
    setImageImporting(true);
    setImageError(null);
    try {
      const res = await fetch("/api/recipes/extract-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: imagePreview }),
      });
      const json = await res.json();
      if (!res.ok) {
        setImageError(json.error ?? "Couldn't read that image.");
        return;
      }
      // A screenshot taken because the site's link was refused still came from that link.
      populateForm({ ...json.recipe, sourceUrl: json.recipe.sourceUrl ?? httpLinkOrNull(url) });
    } catch {
      setImageError("Couldn't read that image. Try again.");
    } finally {
      setImageImporting(false);
    }
  }


  async function importText(text: string, sourceUrl: string | null, imageUrl: string | null = null, creator = creatorInLink(sourceUrl)) {
    setTextImporting(true);
    setTextError(null);
    setLookup(null);
    try {
      const res = await fetch("/api/recipes/extract-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json.noRecipe) setLookup({ caption: text, creator, image: imageUrl, hasRecipe: false });
        else setTextError(json.error ?? "Couldn't read that text.");
        return;
      }
      if (sourceUrl && isSocialLink(sourceUrl) && json.recipe.instructions.length === 0) {
        setLookup({ caption: text, creator, image: imageUrl, hasRecipe: true });
      }
      populateForm({ ...json.recipe, sourceUrl, imageUrl: json.recipe.imageUrl || imageUrl });
    } catch {
      setTextError("Couldn't read that text. Try again.");
    } finally {
      setTextImporting(false);
    }
  }

  // The person picked one of the pages that were found.
  function pickOriginal(match: OriginalMatch) {
    setUrl(match.url);
    if (match.recipe) {
      populateForm({ ...match.recipe, imageUrl: match.recipe.imageUrl || (lookup?.image ?? null) });
      setFormKey((k) => k + 1);
    } else {
      // The site refuses the app: the paste box takes over, with the link kept.
      setPastedText("");
      setPartial(null);
      setUrlError("This site doesn't let other apps read its recipes, but you can still save it.");
      setMode("url");
    }
    setLookup(null);
  }

  function handleImportText(e: React.FormEvent) {
    e.preventDefault();
    if (!pastedText.trim()) return;
    importText(pastedText, sharedSource, sharedImage);
  }

  async function writeIdea(idea: RecipeIdea) {
    setIdeaError(null);
    try {
      const res = await fetch("/api/recipes/ideas/write", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: idea.title, description: idea.description, uses: idea.uses, toBuy: idea.toBuy }),
      });
      const json = await res.json();
      if (!res.ok) {
        setIdeaError(json.error ?? "Couldn't write that recipe out.");
        return;
      }
      setAiGenerated(true);
      populateForm(json.recipe);
    } catch {
      setIdeaError("Couldn't write that recipe out. Check your connection and try again.");
    }
  }

  // Arriving from the Add to Recipe Box shortcut: read the caption right away.
  // Arriving from "What can I make?": import the web recipe, or write out the AI idea.
  useEffect(() => {
    if (sharedImportStarted.current) return;
    sharedImportStarted.current = true;
    const params = new URLSearchParams(window.location.search);

    const ideaUrl = httpLinkOrNull(params.get("importUrl"));
    if (ideaUrl) {
      window.history.replaceState(null, "", "/recipes/new");
      if (params.get("fromIdea")) {
        try {
          const draft = JSON.parse(sessionStorage.getItem(IDEA_DRAFT_KEY) ?? "null");
          if (draft?.title && draft.url === ideaUrl) setWebIdea(draft);
        } catch {
          // No fallback offered; the normal import error still shows.
        }
      }
      setUrl(ideaUrl);
      setMode("url");
      importUrl(ideaUrl);
      return;
    }
    if (params.get("fromIdea")) {
      window.history.replaceState(null, "", "/recipes/new");
      let draft: RecipeIdea | null = null;
      try {
        draft = JSON.parse(sessionStorage.getItem(IDEA_DRAFT_KEY) ?? "null");
      } catch {
        draft = null;
      }
      if (draft?.title) {
        setIdea(draft);
        setMode("idea");
        writeIdea(draft);
        return;
      }
    }

    const text = params.get("sharedText")?.trim();
    if (!text) return;
    const source = httpLinkOrNull(params.get("sharedUrl"));
    window.history.replaceState(null, "", "/recipes/new");
    const image = httpLinkOrNull(params.get("sharedImage"));
    setSharedSource(source);
    setSharedImage(image);
    setPastedText(text);
    setMode("text");
    importText(text, source, image, params.get("sharedBy")?.trim() || creatorInLink(source));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSave(values: RecipeFormValues) {
    const payload = {
      title: values.title,
      sourceUrl: values.sourceUrl || null,
      imageUrl: values.imageUrl || null,
      imageAttributionName: values.imageAttributionName || null,
      imageAttributionUrl: values.imageAttributionUrl || null,
      description: values.description || null,
      servings: values.servings,
      prepMinutes: values.prepMinutes,
      cookMinutes: values.cookMinutes,
      totalMinutes: values.totalMinutes,
      category: values.category,
      cuisine: values.cuisine,
      ingredients: parseIngredientLines(values.ingredientsText),
      instructions: values.instructionsText.split("\n").map((l) => l.trim()).filter(Boolean),
      tags: values.tagsText.split(",").map((t) => t.trim()).filter(Boolean),
      aiGenerated,
    };

    const res = await fetch("/api/recipes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "Couldn't save this recipe.");
    dropDraft();
    router.push(`/recipes/${json.id}?saved=1`);
  }

  function startOver() {
    if (draftKey) setDraft(readDraft(draftKey));
    setFormValues(null);
    setPartial(null);
    setLookup(null);
    setSharedImage(null);
    setSmart("");
    setSmartHint(null);
    setUrl("");
    setUrlError(null);
    setImagePreview(null);
    setImageError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setPastedText("");
    setTextError(null);
    setSharedSource(null);
    setIdea(null);
    setIdeaError(null);
    setWebIdea(null);
    setAiGenerated(false);
    setMode("choose");
  }

  const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const importedCount = formValues
    ? `${count(parseIngredientLines(formValues.ingredientsText).length, "ingredient")}, ${count(formValues.instructionsText.split("\n").filter((l) => l.trim()).length, "step")}`
    : "";
  const social = isSocialLink(url);
  const findOriginal = lookup && (
    <FindOriginal
      key={lookup.caption}
      caption={lookup.caption}
      creator={lookup.creator}
      hasRecipe={lookup.hasRecipe}
      onPick={pickOriginal}
    />
  );

  return (
    <div className="mx-auto max-w-2xl lg:max-w-none">
      <h1 className="page-title">Add a recipe</h1>

      {mode === "choose" && (
        <div className="mt-5">
          {draft && (
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-mustard-50 px-4 py-3 text-sm text-ink">
              <span className="min-w-0 flex-1">
                You didn&apos;t finish saving <strong>{draft.values.title.trim() || "a recipe"}</strong>.
              </span>
              <button type="button" onClick={dropDraft} className="py-1 font-semibold text-ink-light">Discard</button>
              <button
                type="button"
                onClick={() => { setAiGenerated(draft.aiGenerated); setFormValues(draft.values); setMode(draft.mode); }}
                className="py-1 font-semibold text-brand-ink"
              >
                Continue
              </button>
            </div>
          )}
          <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-stretch lg:gap-5">
          <form onSubmit={handleSmartSubmit} className="card p-4 sm:p-6">
            <label className="label" htmlFor="smart">Paste a link or the recipe itself</label>
            <textarea
              id="smart"
              autoFocus
              rows={3}
              className="input min-h-[96px] resize-y lg:min-h-[150px]"
              placeholder="https://… or the full recipe text"
              value={smart}
              onChange={(e) => { setSmart(e.target.value); setSmartHint(null); }}
            />
            {smartHint && <p className="mt-2 text-sm text-danger">{smartHint}</p>}
            <button type="submit" disabled={!smart.trim()} className="btn-primary mt-3 w-full sm:w-auto sm:px-8">
              Add recipe
            </button>
            <p className="mt-3 text-xs text-ink-light">
              Links work for most recipe sites. If a site blocks the app, copy the recipe text from the page and paste that instead.
            </p>
          </form>

          <div className="mt-3 grid grid-cols-2 gap-3 lg:mt-0 lg:grid-cols-1 lg:gap-5">
            <label className="card flex cursor-pointer flex-col gap-1 p-4 hover:border-linen-400">
              <Icon name="camera" size={22} className="mb-1 text-brand-ink" />
              <span className="font-display text-lg font-semibold leading-tight text-ink">From a photo</span>
              <span className="text-xs text-ink-light">A screenshot, cookbook page or recipe card</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(e) => { handleImageSelected(e); setMode("image"); }}
              />
            </label>
            <button onClick={() => { setFormValues(null); setMode("manual"); }} className="card flex flex-col gap-1 p-4 text-left hover:border-linen-400">
              <Icon name="pencil" size={22} className="mb-1 text-brand-ink" />
              <span className="font-display text-lg font-semibold leading-tight text-ink">Type it in</span>
              <span className="text-xs text-ink-light">Write the recipe yourself</span>
            </button>
          </div>
          </div>
        </div>
      )}

      {mode === "url" && (
        <form onSubmit={handleImportUrl} className="card mt-5 max-w-3xl space-y-3 p-4 sm:p-6">
          <button type="button" onClick={startOver} className="text-sm font-medium text-ink-light hover:text-ink">← Back</button>
          <label className="label" htmlFor="url">Paste a recipe link</label>
          <div className="flex gap-2">
            <input
              id="url" className="input" placeholder="https://example.com/amazing-lasagna"
              value={url} onChange={(e) => setUrl(e.target.value)}
            />
            <button type="submit" disabled={urlImporting} className="btn-primary shrink-0">
              {urlImporting ? "Importing…" : "Import"}
            </button>
          </div>
          {urlError && (
            <div className="space-y-3 border-t border-linen-300/70 pt-4">
              <p className="font-medium text-ink">{urlError}</p>
              <p className="text-sm text-ink-light">
                {httpLinkOrNull(url) ? (
                  <a href={url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-ink">
                    Open the {social ? "post" : "page"} ↗
                  </a>
                ) : (
                  "Open the page"
                )}
                {social
                  ? ", copy its caption, and paste it here."
                  : ", copy the ingredients and steps, and paste them here. Extra text is fine."}
              </p>
              <textarea
                id="rescueText"
                aria-label={social ? "The post's caption" : "The recipe's text"}
                rows={5}
                className="input min-h-[120px] resize-y"
                placeholder={social ? "Paste the caption" : "Paste the recipe"}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
              />
              {textError && <p className="text-sm text-danger">{textError}</p>}
              <button
                type="button"
                disabled={!pastedText.trim() || textImporting}
                onClick={() => importText(pastedText, httpLinkOrNull(url), partial?.imageUrl ?? null)}
                className="btn-primary w-full sm:w-auto"
              >
                {textImporting ? "Reading it…" : "Add recipe"}
              </button>
              {findOriginal}
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                <button type="button" onClick={() => setMode("image")} className="py-1 font-semibold text-brand-ink">
                  Use a screenshot instead
                </button>
                <button
                  type="button"
                  onClick={() =>
                    populateForm({
                      title: "", imageUrl: null, description: null, servings: null, prepMinutes: null, cookMinutes: null,
                      totalMinutes: null, category: null, cuisine: null, ingredients: [], instructions: [],
                      ...partial,
                      sourceUrl: httpLinkOrNull(url),
                    })
                  }
                  className="py-1 font-semibold text-brand-ink"
                >
                  Type it in
                </button>
              </div>
            </div>
          )}
          {urlError && webIdea && webIdea.url === url && (
            <div className="space-y-2 rounded-lg bg-mustard-50 p-3 text-sm text-ink">
              <p>
                This site doesn&apos;t let the app read its recipes. Claude can write its own version of
                &ldquo;{webIdea.title}&rdquo; instead. It&apos;s marked untested until you&apos;ve cooked it.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const fallback: RecipeIdea = { ...webIdea, kind: "ai", url: null, site: null };
                    setIdea(fallback);
                    setMode("idea");
                    writeIdea(fallback);
                  }}
                  className="btn-primary"
                >
                  Have Claude write a version
                </button>
                <a href={webIdea.url} target="_blank" rel="noopener noreferrer" className="underline">
                  View on site ↗
                </a>
              </div>
            </div>
          )}
        </form>
      )}

      {mode === "image" && (
        <div className="card mt-5 max-w-3xl space-y-3 p-4 sm:p-6">
          <button type="button" onClick={startOver} className="text-sm font-medium text-ink-light hover:text-ink">← Back</button>
          <label className="label">Upload a screenshot or photo</label>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleImageSelected}
            className="block w-full text-sm text-ink-light file:mr-3 file:rounded-lg file:border-0 file:bg-linen-200 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-ink hover:file:bg-linen-300"
          />
          {imagePreview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imagePreview} alt="Selected screenshot preview" className="mt-2 max-h-80 rounded-card border border-linen-300 object-contain" />
          )}
          {imageError && <p className="text-sm text-danger">{imageError}</p>}
          <button
            type="button"
            onClick={handleImportImage}
            disabled={!imagePreview || imageImporting}
            className="btn-primary"
          >
            {imageImporting ? "Reading image…" : "Extract recipe"}
          </button>
          <p className="text-xs text-ink-light">
            Works on screenshots of recipe pages, photos of cookbook pages, or clear handwritten recipe cards.
          </p>
        </div>
      )}

      {mode === "text" && (
        <form onSubmit={handleImportText} className="card mt-5 max-w-3xl space-y-3 p-4 sm:p-6">
          <button type="button" onClick={startOver} className="text-sm font-medium text-ink-light hover:text-ink">← Back</button>
          <label className="label" htmlFor="pastedText">Paste the recipe text</label>
          <p className="text-xs text-ink-light">
            Select and copy the recipe from the page — title, ingredients, and instructions. Stray text like ads or comments is fine to include; it'll be ignored.
          </p>
          <textarea
            id="pastedText"
            rows={lookup ? 5 : 12}
            className="input resize-y"
            placeholder="Paste the recipe text here…"
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
          />
          {textError && <p className="text-sm text-danger">{textError}</p>}
          <button type="submit" disabled={!pastedText.trim() || textImporting} className={lookup ? "btn-secondary" : "btn-primary"}>
            {textImporting ? "Reading text…" : "Extract recipe"}
          </button>
          {findOriginal}
        </form>
      )}

      {mode === "manual" && (
        <div className="mt-6">
          <button type="button" onClick={startOver} className="mb-3 text-sm font-medium text-ink-light hover:text-ink">← Back</button>
          <RecipeForm initial={formValues ?? emptyRecipeForm} onSubmit={handleSave} onChange={keepDraft} submitLabel="Save recipe" />
        </div>
      )}

      {mode === "idea" && idea && (
        <div className="card mt-5 max-w-3xl space-y-3 p-4 sm:p-6">
          <p className="label">New idea</p>
          <p className="font-display text-xl text-ink">{idea.title}</p>
          {ideaError ? (
            <>
              <p className="text-sm text-danger">{ideaError}</p>
              <div className="flex gap-2">
                <button onClick={() => writeIdea(idea)} className="btn-primary">Try again</button>
                <button onClick={() => router.back()} className="btn-secondary">Back to ideas</button>
              </div>
            </>
          ) : (
            <p className="flex items-center gap-3 text-sm text-ink-light">
              <span className="inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-linen-300 border-t-brand" />
              Writing out the full recipe… about 15 seconds.
            </p>
          )}
        </div>
      )}

      {mode === "review" && formValues && (
        <div className="mt-6">
          <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-forest-50 px-4 py-3 text-sm text-forest-dark">
            <span>
              {aiGenerated
                ? "Written by Claude. Review it and save it to your box. It's marked “AI-generated” until you've cooked it."
                : `Got it: ${importedCount}. Check it over, or save it now and edit later.`}
            </span>
            <button type="submit" form={RECIPE_FORM_ID} className="btn-primary shrink-0">Save</button>
          </div>
          <button type="button" className="mb-3 text-sm font-medium text-ink-light hover:text-ink" onClick={() => { dropDraft(); startOver(); }}>← Start over</button>
          {findOriginal && <div className="mb-4">{findOriginal}</div>}
          <RecipeForm key={formKey} initial={formValues} onSubmit={handleSave} onChange={keepDraft} submitLabel="Save recipe" />
        </div>
      )}
    </div>
  );
}
