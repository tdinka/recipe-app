import * as cheerio from "cheerio";
import { safeFetch } from "@/lib/safe-fetch";
import { parseDurationToMinutes } from "@/lib/duration";
import { parseIngredientLine, type ParsedIngredient } from "@/lib/ingredient-parser";
import { CATEGORIES } from "@/lib/constants";

export interface ExtractedRecipe {
  title: string;
  sourceUrl: string;
  imageUrl: string | null;
  description: string | null;
  servings: number | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  // Only set when the source only publishes a combined time (no prep/cook split).
  totalMinutes: number | null;
  category: string | null;
  cuisine: string | null;
  tags: string[];
  ingredients: ParsedIngredient[];
  instructions: string[];
}

export class RecipeExtractionError extends Error {}
/** The page exists, but its site won't let the app read it. */
export class SiteRefusedError extends RecipeExtractionError {}

// Some sites publish text with HTML codes left in ("It&#x27;s", "salt &amp; pepper").
// Turns those back into the real characters. Any "<" is kept as plain text.
function decodeEntities(text: string): string {
  if (!text.includes("&")) return text;
  return cheerio.load(text.replace(/</g, "&lt;"), null, false).text();
}

function textOf(value: unknown): string | null {
  if (typeof value === "string") return decodeEntities(value).trim() || null;
  if (Array.isArray(value)) return textOf(value[0]);
  if (value && typeof value === "object") {
    // Common schema.org patterns: { "@value": "..." } or { name: "..." } or { text: "..." }
    const obj = value as Record<string, unknown>;
    return textOf(obj["@value"] ?? obj.name ?? obj.text ?? null);
  }
  return null;
}


// recipeCategory is inconsistently published across sites — sometimes a single
// clean value ("Dinner"), sometimes a comma-separated pile of terms ("Dinner,
// Main Course, Poultry"), sometimes an actual array. This splits everything
// into individual terms, matches the first one found in our fixed CATEGORIES
// list to use as the real category, and returns any leftover terms as tags.
const CATEGORY_WORDS: [RegExp, (typeof CATEGORIES)[number]][] = [
  [/^(mains?|main (course|dish)(es)?|entr[ée]es?|supper)$/i, "Dinner"],
  [/^brunch$/i, "Breakfast"],
  [/^desserts|^(cakes?|cookies|baked treats|sweets)$/i, "Dessert"],
  [/^snacks|^(appetizers?|starters?)$/i, "Snack"],
  [/^(drinks|beverages?|cocktails?)$/i, "Drink"],
  [/^(sides|side dish(es)?)$/i, "Side"],
  [/^(sauces?|condiments?|dressings?)$/i, "Sauce/Base"],
];
export function categoryAndTagsOf(value: unknown): { category: string | null; tags: string[] } {  let terms: string[] = [];
  if (typeof value === "string") {
    terms = value.split(",").map((t) => t.trim()).filter(Boolean);
  } else if (Array.isArray(value)) {
    terms = value.flatMap((entry) => {
      const text = textOf(entry);
      return text ? text.split(",").map((t) => t.trim()).filter(Boolean) : [];
    });
  }

  let category: string | null = null;
  const leftoverTags: string[] = [];
  for (const term of terms) {
    const match = CATEGORIES.find((c) => c.toLowerCase() === term.toLowerCase());
    if (match && !category) {
      category = match;
    } else {
      leftoverTags.push(term);
    }
  }

  // No exact match: go by the words sites commonly use instead. They stay on as tags.
  if (!category) {
    for (const term of terms) {
      const match = CATEGORY_WORDS.find(([pattern]) => pattern.test(term));
      if (match) {
        category = match[1];
        break;
      }
    }
  }

  return { category, tags: leftoverTags };
}

function imageOf(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return imageOf(value[0]);
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return textOf(obj.url) ?? null;
  }
  return null;
}

function servingsOf(value: unknown): number | null {
  const text = textOf(value);
  if (!text) return null;
  const match = text.match(/\d+/);
  return match ? parseInt(match[0], 10) : null;
}

function ingredientsOf(value: unknown): ParsedIngredient[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => textOf(entry))
    .filter((entry): entry is string => Boolean(entry))
    .map((entry) => parseIngredientLine(entry));
}

// The structured data lists ingredients as one flat list, but many recipes split
// them into parts ("Meatballs", "Soup", "To garnish"). Those headings only appear
// on the visible page, so read them from the common recipe plugins' markup.
// Returns one group name (or null) per ingredient line, in page order.
function ingredientGroupsFromPage($: cheerio.CheerioAPI): (string | null)[] {
  // WP Recipe Maker (skipping the "jump to recipe" snippet box, which has no ingredients)
  const wprm = $(".wprm-recipe-ingredients-container").first();
  if (wprm.length) {
    const groups: (string | null)[] = [];
    wprm.find(".wprm-recipe-ingredient-group").each((_, el) => {
      const name = $(el).find(".wprm-recipe-group-name").first().text().trim() || null;
      $(el).find(".wprm-recipe-ingredient").each(() => {
        groups.push(name);
      });
    });
    if (groups.length) return groups;
  }

  // Tasty Recipes and Mediavine Create: headings followed by lists.
  const container = $(".tasty-recipes-ingredients, .mv-create-ingredients").first();
  if (container.length) {
    const groups: (string | null)[] = [];
    let current: string | null = null;
    container.find("h3, h4, li").each((_, el) => {
      if (el.tagName === "li") {
        groups.push(current);
      } else {
        current = $(el).text().trim().replace(/:$/, "") || null;
      }
    });
    return groups;
  }
  return [];
}

function withGroups(ingredients: ParsedIngredient[], groups: (string | null)[]): ParsedIngredient[] {
  // Only trust the headings if the page lists exactly the same number of ingredients.
  if (groups.length !== ingredients.length || !groups.some(Boolean)) return ingredients;
  return ingredients.map((ing, i) => (groups[i] ? { ...ing, group: groups[i] } : ing));
}

function instructionsOf(value: unknown): string[] {
  if (typeof value === "string") {
    // Some sites put the whole method as one HTML/plain-text blob; split on line breaks.
    return value
      .split(/\r?\n+/)
      .map((s) => decodeEntities(s.replace(/<[^>]+>/g, "")).trim())
      .filter(Boolean);
  }
  if (!Array.isArray(value)) return [];

  const steps: string[] = [];
  for (const entry of value) {
    if (typeof entry === "string") {
      steps.push(decodeEntities(entry).trim());
      continue;
    }
    if (entry && typeof entry === "object") {
      const obj = entry as Record<string, unknown>;
      if (obj["@type"] === "HowToSection" && Array.isArray(obj.itemListElement)) {
        steps.push(...instructionsOf(obj.itemListElement));
        continue;
      }
      const text = textOf(obj.text ?? obj.name);
      if (text) steps.push(text);
    }
  }
  return steps.filter(Boolean);
}

// Falls back to HTML microdata (itemprop="prepTime"/"cookTime") when the
// JSON-LD recipe node doesn't include a given field at all — some sites only
// mark these up on the visible page rather than in structured data.
function findMicrodataDuration($: cheerio.CheerioAPI, prop: "prepTime" | "cookTime" | "totalTime"): string | null {
  const el = $(`[itemprop="${prop}"]`).first();
  if (el.length === 0) return null;
  return el.attr("datetime") || el.attr("content") || el.text().trim() || null;
}
// Some sites (Smitten Kitchen, and others on WordPress's Jetpack recipe block) have no JSON-LD
// at all: the recipe is only marked on the visible page, with itemprop attributes or the older
// "h-recipe" class names. Reads the same fields from there. Null when the page has neither.
function recipeFromMarkup($: cheerio.CheerioAPI): Pick<ExtractedRecipe, "title" | "servings" | "ingredients" | "instructions"> | null {
  const marked = $('[itemtype*="schema.org/Recipe"], .h-recipe, .hrecipe').first();
  const scope = marked.length ? marked : $("html");
  const clean = (text: string) => text.replace(/\s+/g, " ").trim();

  let lines = scope.find('[itemprop="recipeIngredient"], [itemprop="ingredients"]');
  if (!lines.length) lines = scope.find(".p-ingredient");
  if (!lines.length) return null;

  // Headings that sit among the ingredients ("To finish") become the parts of the list.
  const list = lines.first().parent();
  const around = list.is("ul, ol") && list.parent().children("ul, ol").length > 1 ? list.parent() : list;
  const lineSet = new Set(lines.toArray());
  const ingredients: ParsedIngredient[] = [];
  let group: string | null = null;
  around.find("*").each((_, el) => {
    if (lineSet.has(el)) {
      const text = clean($(el).text());
      if (text) ingredients.push(group ? { ...parseIngredientLine(text), group } : parseIngredientLine(text));
    } else if (/^h[2-6]$/.test(el.tagName) && !$(el).closest('[itemprop="recipeIngredient"], [itemprop="ingredients"], .p-ingredient').length) {
      group = clean($(el).text()).replace(/:$/, "") || null;
    }
  });
  // The ingredients weren't gathered in one place after all: take them as a plain list.
  if (ingredients.length !== lines.length) {
    ingredients.length = 0;
    lines.each((_, el) => {
      const text = clean($(el).text());
      if (text) ingredients.push(parseIngredientLine(text));
    });
  }

  let steps = scope.find('[itemprop="recipeInstructions"]');
  if (!steps.length) steps = scope.find(".e-instructions, .instructions").first();
  const instructions: string[] = [];
  steps.each((_, el) => {
    const items = $(el).find("li");
    if (items.length) {
      items.each((_, li) => { instructions.push(clean($(li).text())); });
      return;
    }
    // One block of writing: each paragraph or line break is a step.
    const html = ($(el).html() ?? "").replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n");
    instructions.push(...cheerio.load(`<div>${html}</div>`)("div").first().text().split(/\n+/).map(clean));
  });

  const title = clean(scope.find('[itemprop="name"], .p-name').first().text());
  const servings = clean(scope.find('[itemprop="recipeYield"], .p-yield').first().text());
  return {
    title,
    servings: servingsOf(servings),
    ingredients,
    instructions: instructions.filter(Boolean),
  };
}


function findRecipeNode(node: unknown): Record<string, unknown> | null {
  if (!node) return null;

  if (Array.isArray(node)) {
    for (const entry of node) {
      const found = findRecipeNode(entry);
      if (found) return found;
    }
    return null;
  }

  if (typeof node === "object") {
    const obj = node as Record<string, unknown>;
    const type = obj["@type"];
    const typeList = Array.isArray(type) ? type : [type];
    if (typeList.some((t) => typeof t === "string" && t.toLowerCase() === "recipe")) {
      return obj;
    }
    if (Array.isArray(obj["@graph"])) {
      const found = findRecipeNode(obj["@graph"]);
      if (found) return found;
    }
  }

  return null;
}

export async function extractRecipeFromUrl(url: string): Promise<ExtractedRecipe> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new RecipeExtractionError("That doesn't look like a valid URL.");
  }
  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    throw new RecipeExtractionError("Only http(s) links are supported.");
  }

  let html: string;
  try {
    const res = await safeFetch(parsedUrl, {
      headers: {
        // Some recipe sites block requests with no browser-like UA.
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      if (res.status === 404 || res.status === 410) {
        throw new RecipeExtractionError("That page doesn't exist any more. Check the link, or paste the recipe's text below.");
      }
      throw new SiteRefusedError("This site doesn't let other apps read its recipes, but you can still save it.");
    }
    html = await res.text();
  } catch (err) {
    if (err instanceof RecipeExtractionError) throw err;
    throw new RecipeExtractionError("Couldn't reach that URL. Check the link and try again.");
  }

  const $ = cheerio.load(html);

  let recipeNode: Record<string, unknown> | null = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    if (recipeNode) return;
    try {
      const json = JSON.parse($(el).contents().text());
      recipeNode = findRecipeNode(json);
    } catch {
      // Malformed JSON-LD on the page — skip it and keep looking.
    }
  });

  const ogTitle = $('meta[property="og:title"]').attr("content");
  const ogImage = $('meta[property="og:image"]').attr("content");
  const ogDescription = $('meta[property="og:description"]').attr("content");

  if (!recipeNode) {
    // No JSON-LD: read what the page itself marks as the recipe, and failing that salvage
    // the Open Graph tags so the user still gets a usable starting point.
    const marked = recipeFromMarkup($);
    const title = marked?.title || ogTitle || $("title").text().trim();
    if (!title) {
      throw new RecipeExtractionError(
        "We couldn't find recipe details on that page. Try a different link, or add the recipe manually."
      );
    }
    return {
      title,
      sourceUrl: parsedUrl.toString(),
      imageUrl: ogImage || null,
      description: ogDescription || null,
      servings: marked?.servings ?? null,
      prepMinutes: parseDurationToMinutes(findMicrodataDuration($, "prepTime")),
      cookMinutes: parseDurationToMinutes(findMicrodataDuration($, "cookTime")),
      totalMinutes: parseDurationToMinutes(findMicrodataDuration($, "totalTime")),
      category: null,
      cuisine: null,
      tags: [],
      ingredients: marked?.ingredients ?? [],
      instructions: marked?.instructions ?? [],
    };
  }

  const node = recipeNode as Record<string, unknown>;

  return {
    title: textOf(node.name) || ogTitle || "Untitled recipe",
    sourceUrl: parsedUrl.toString(),
    imageUrl: imageOf(node.image) || ogImage || null,
    description: textOf(node.description) || ogDescription || null,
    servings: servingsOf(node.recipeYield),
    prepMinutes: parseDurationToMinutes(node.prepTime) ?? parseDurationToMinutes(findMicrodataDuration($, "prepTime")),
    cookMinutes: parseDurationToMinutes(node.cookTime) ?? parseDurationToMinutes(findMicrodataDuration($, "cookTime")),
    totalMinutes: parseDurationToMinutes(node.totalTime) ?? parseDurationToMinutes(findMicrodataDuration($, "totalTime")),
        ...categoryAndTagsOf(node.recipeCategory),
    cuisine: textOf(node.recipeCuisine),
    ingredients: withGroups(ingredientsOf(node.recipeIngredient), ingredientGroupsFromPage($)),
    instructions: instructionsOf(node.recipeInstructions),
  };
}