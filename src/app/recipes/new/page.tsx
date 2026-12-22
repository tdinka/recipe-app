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
import { isOnlyAName, linkIn, sortTypedRecipe } from "@/lib/typed-recipe";
import { shrinkPhoto } from "@/lib/shrink-photo";

type Mode = "choose" | "url" | "image" | "text" | "manual" | "idea" | "review";

function fileToDataUrl(file: Blob): Promise<string> {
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

/** The iPhone app's way in, or nothing in an ordinary browser. */
function appBridge() {
  return (window as unknown as {
    webkit?: { messageHandlers?: { recipeBox?: { postMessage: (message: unknown) => void } } };
  }).webkit?.messageHandlers?.recipeBox;
}

/** True when the page is inside the Recipe Box iPhone app and the app took the link. */
function askAppToReadPost(link: string) {
  const bridge = appBridge();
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
  const boxRef = useRef<HTMLTextAreaElement>(null);
  // What's typed in the box is kept on this device too, until it's saved or cleared.
  const textKey = draftKey && `${draftKey}:text`;
  const [textRestored, setTextRestored] = useState(false);
  useEffect(() => {
    if (!textKey || textRestored) return;
    try {
      const kept = JSON.parse(window.localStorage.getItem(textKey) ?? "null");
      if (typeof kept?.text === "string" && Date.now() - kept.savedAt < DRAFT_DAYS * 86_400_000) setSmart((now) => now || kept.text);
    } catch {
      // Nothing readable was kept.
    }
    setTextRestored(true);
  }, [textKey, textRestored]);
  useEffect(() => {
    if (!textKey || !textRestored) return;
    try {
      // From the review form on, the unsaved recipe itself is what's kept.
      if (smart.trim() && !linkIn(smart) && mode !== "review" && mode !== "manual") {
        window.localStorage.setItem(textKey, JSON.stringify({ text: smart, savedAt: Date.now() }));
      } else window.localStorage.removeItem(textKey);
    } catch {
      // Storage full or switched off: the box still works, it just isn't kept.
    }
  }, [smart, mode, textKey, textRestored]);
  // Ready to type on a computer; on a phone the keyboard would cover the photo option.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) boxRef.current?.focus();
  }, []);
  const [url, setUrl] = useState("");
  const [urlImporting, setUrlImporting] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  // What a page without a readable recipe did give us (its title and picture).
  const [partial, setPartial] = useState<ExtractedRecipe | null>(null);

  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageImporting, setImageImporting] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);

  const [pastedText, setPastedText] = useState("");
  const [textImporting, setTextImporting] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);
  // The post a recipe came from, when it was sent here by the Add to Recipe Box shortcut.
  const [sharedSource, setSharedSource] = useState<string | null>(null);
  // Known only once the page is on the phone, so the first paint matches the server's.
  const [inApp, setInApp] = useState(false);
  useEffect(() => setInApp(Boolean(appBridge())), []);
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

  // The one box on the first screen. A link is fetched, a dish's name opens the form,
  // and anything else is read as a recipe, whether it was pasted or typed.
  function handleSmartSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = smart.trim();
    if (!value) return;
    const link = linkIn(value);
    if (link) {
      setUrl(link);
      setMode("url");
      importUrl(link);
      return;
    }
    if (isOnlyAName(value)) {
      setFormValues({ ...emptyRecipeForm, title: value });
      setMode("manual");
      return;
    }
    setPastedText(value);
    setMode("text");
    importText(value, null);
  }

  // The way past the reader: the same words, sorted into the form to finish by hand.
  function fillInByHand() {
    setLookup(null);
    setFormValues({ ...emptyRecipeForm, ...sortTypedRecipe(pastedText), sourceUrl: sharedSource, imageUrl: sharedImage });
    setMode("manual");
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

    e.target.value = ""; // so the same photo can be picked again
    setMode("image");
    setImagePreview(null);
    setImageImporting(true);
    let image: string;
    try {
      // Big camera photos are shrunk to fit. Screenshots are left alone, so small print stays sharp.
      const ready = file.size < 5 * 1024 * 1024 && /^image\/(png|jpeg|webp)$/.test(file.type);
      image = await fileToDataUrl(ready ? file : await shrinkPhoto(file, 3000));
    } catch {
      setImageError("That file couldn't be opened as a photo. Try a different one.");
      setImageImporting(false);
      return;
    }
    setImagePreview(image);
    readImage(image);
  }

  async function readImage(image: string) {
    setImageImporting(true);
    setImageError(null);
    try {
      const res = await fetch("/api/recipes/extract-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image }),
      });
      const json = await res.json();
      if (!res.ok) {
        setImageError(json.error ?? "Couldn't read that photo.");
        return;
      }
      // A screenshot taken because the site's link was refused still came from that link.
      populateForm({ ...json.recipe, sourceUrl: json.recipe.sourceUrl ?? httpLinkOrNull(url) });
    } catch {
      setImageError("Couldn't read that photo. Check your connection and try again.");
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
        if (json.noRecipe) {
          setTextError("We couldn't find ingredients or steps in that.");
          // Long enough to be a post's caption, or known to be one: offer to look for the recipe.
          if (sourceUrl || text.length >= 150) setLookup({ caption: text, creator, image: imageUrl, hasRecipe: false });
        } else setTextError(json.error ?? "Couldn't read that text.");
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
    // The box keeps what was typed, so going back never means typing it again.
    setUrl("");
    setUrlError(null);
    setImagePreview(null);
    setImageError(null);
    setPastedText("");
    setTextError(null);
    setSharedSource(null);
    setIdea(null);
    setIdeaError(null);
    setWebIdea(null);
    setAiGenerated(false);
    setMode("choose");
  }

  // Back from the form. With only a name in it, the box still has that, so there's nothing to keep.
  function leaveForm() {
    const kept = draftKey ? readDraft(draftKey) : null;
    if (kept && !kept.values.ingredientsText.trim() && !kept.values.instructionsText.trim()) dropDraft();
    startOver();
  }

  const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const importedCount = formValues
    ? `${count(parseIngredientLines(formValues.ingredientsText).length, "ingredient")}, ${count(formValues.instructionsText.split("\n").filter((l) => l.trim()).length, "step")}`
    : "";
  const boxHasLink = linkIn(smart) !== null;
  const sharedFrom = /instagram\.com/i.test(sharedSource ?? "") ? "Instagram post" : /tiktok\.com/i.test(sharedSource ?? "") ? "TikTok post" : null;
  const photoInput = (
    <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={handleImageSelected} />
  );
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
        <div className="mt-5 max-w-3xl">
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
                Open it
              </button>
            </div>
          )}
          <form onSubmit={handleSmartSubmit} className="card p-4 sm:p-6">
            <label className="section-title block" htmlFor="smart">Paste a link, or write the recipe</label>
            {/* Instagram is only promised inside the iPhone app: the website alone can't read its posts. */}
            <p id="smart-help" className="mt-1 text-sm text-ink-light">
              {inApp
                ? "Paste a link from a website or Instagram and the app gets the recipe for you."
                : "Paste a link from a recipe website and the app gets the recipe for you."}
              {" "}Or type one any way you like. You check it before saving.
            </p>
            <textarea
              id="smart"
              ref={boxRef}
              aria-describedby="smart-help"
              rows={7}
              className="input mt-4 min-h-[190px] resize-y !text-base lg:min-h-[240px]"
              placeholder={"https://…\n\nor\n\nBanana pancakes\n2 bananas, 2 eggs\nMash, mix and fry"}
              value={smart}
              onChange={(e) => setSmart(e.target.value)}
            />
            <button type="submit" disabled={!smart.trim()} className="btn-primary mt-3 w-full sm:w-auto sm:px-8">
              {boxHasLink ? "Get the recipe" : "Continue"}
            </button>
          </form>

          <p className="my-3 text-center text-sm text-ink-light" aria-hidden="true">or</p>

          <label className="card flex cursor-pointer items-center gap-4 p-4 transition-colors focus-within:ring-4 focus-within:ring-ink/10 hover:bg-linen-100 sm:px-6">
            <Icon name="camera" size={26} className="text-brand-ink" />
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-ink">Take or choose a photo</span>
              <span className="block text-sm text-ink-light">A cookbook page, recipe card or screenshot</span>
            </span>
            <span aria-hidden="true" className="text-ink-light">›</span>
            {photoInput}
          </label>

          {inApp && (
            <p className="mt-4 flex items-center justify-center gap-2 text-sm text-ink-light">
              <Icon name="instagram" size={16} className="shrink-0" />
              In Instagram, tap Share, then Recipe Box.
            </p>
          )}
        </div>
      )}

      {mode === "url" && urlImporting && <Reading text="Getting the recipe from that link…" />}

      {mode === "url" && !urlImporting && (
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
                <label className="cursor-pointer py-1 font-semibold text-brand-ink">
                  Use a screenshot instead
                  {photoInput}
                </label>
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
                  Fill in the form yourself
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
        <div className="card mt-5 max-w-3xl space-y-4 p-4 sm:p-6">
          {!imageImporting && (
            <button type="button" onClick={startOver} className="text-sm font-medium text-ink-light hover:text-ink">← Back</button>
          )}
          {imageImporting && <Spinner text="Reading your photo… about 15 seconds." />}
          {imageError && <p className="font-medium text-ink" role="alert">{imageError}</p>}
          {imagePreview && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imagePreview} alt="The photo you picked" className="max-h-80 max-w-full rounded-card border border-linen-300 object-contain" />
          )}
          {imageError && (
            <div className="flex flex-wrap gap-2">
              <label className="btn-primary cursor-pointer">Choose another photo{photoInput}</label>
              {imagePreview && (
                <button type="button" onClick={() => readImage(imagePreview)} className="btn-secondary">Try again</button>
              )}
            </div>
          )}
        </div>
      )}

      {mode === "text" && textImporting && <Reading text={sharedFrom ? `Reading the ${sharedFrom}… about 15 seconds. You check the recipe before it's saved.` : "Reading your recipe… about 15 seconds."} />}

      {mode === "text" && !textImporting && (
        <form onSubmit={handleImportText} className="card mt-5 max-w-3xl space-y-3 p-4 sm:p-6">
          <button type="button" onClick={startOver} className="text-sm font-medium text-ink-light hover:text-ink">← Back</button>
          {textError && <p className="font-medium text-ink" role="alert">{textError}</p>}
          <label className="label" htmlFor="pastedText">{sharedSource ? "The post's caption" : "What you wrote"}</label>
          <textarea
            id="pastedText"
            rows={lookup ? 5 : 10}
            className="input resize-y !text-base"
            value={pastedText}
            onChange={(e) => { setPastedText(e.target.value); if (!sharedSource) setSmart(e.target.value); }}
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={!pastedText.trim()} className={lookup ? "btn-secondary" : "btn-primary"}>Try again</button>
            <button type="button" onClick={fillInByHand} className="btn-secondary">Fill in the form yourself</button>
          </div>
          {findOriginal}
        </form>
      )}

      {mode === "manual" && (
        <div className="mt-6">
          <button type="button" onClick={leaveForm} className="mb-3 text-sm font-medium text-ink-light hover:text-ink">← Back</button>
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
          <button type="button" className="mb-3 text-sm font-medium text-ink-light hover:text-ink" onClick={() => { dropDraft(); startOver(); }}>← Back</button>
          {findOriginal && <div className="mb-4">{findOriginal}</div>}
          <RecipeForm key={formKey} initial={formValues} onSubmit={handleSave} onChange={keepDraft} submitLabel="Save recipe" />
        </div>
      )}
    </div>
  );
}

function Spinner({ text }: { text: string }) {
  return (
    <p role="status" className="flex items-center gap-3 text-ink">
      <span className="inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-linen-300 border-t-brand" />
      {text}
    </p>
  );
}

function Reading({ text }: { text: string }) {
  return <div className="card mt-5 max-w-3xl p-5 sm:p-6"><Spinner text={text} /></div>;
}
