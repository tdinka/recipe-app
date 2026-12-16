import { parseIngredientLine } from "@/lib/ingredient-parser";

// Helpers for the one box on "Add a recipe", where people paste a link, paste a
// recipe, or type their own.

/** The address, when the box holds only a link ("site.com/page" counts), else null. */
export function linkIn(text: string): string | null {
  const value = text.trim();
  if (/^https?:\/\/\S+$/i.test(value)) return value;
  // A real ending is needed, so "salt.pepper" typed in a hurry isn't taken for a site.
  return /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(\/\S*)?$/i.test(value) && /\/|^www\.|\.(com|org|net|co|uk|io|blog|recipes|food|kitchen)$/i.test(value)
    ? `https://${value}`
    : null;
}

/** Just a dish's name ("Grandma's pancakes"): nothing to read yet, so the form opens with it filled in. */
export function isOnlyAName(text: string): boolean {
  const value = text.trim();
  return value.length <= 70 && !/[\n\d,;:½¼¾⅓⅔]/.test(value) && value.split(/\s+/).length <= 9;
}

const INGREDIENTS = /^(the )?ingredients?:?$/i;
const STEPS = /^(steps?|method|instructions?|directions?|preparation|how to make( it)?):?$/i;

/**
 * A rough sort of typed text into the form's boxes, for when the reader isn't available
 * or the person would rather do it by hand. Every line ends up somewhere.
 */
export function sortTypedRecipe(text: string): { title: string; ingredientsText: string; instructionsText: string } {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const ingredients: string[] = [];
  const steps: string[] = [];
  let title = "";
  let section: "ingredients" | "steps" | null = null;
  lines.forEach((line, i) => {
    if (INGREDIENTS.test(line)) { section = "ingredients"; return; }
    if (STEPS.test(line)) { section = "steps"; return; }
    const numbered = /^\d+[.)]\s+/.test(line);
    const plain = line.replace(/^(\d+[.)]|[-•*])\s+/, "");
    if (i === 0 && !numbered && plain.length <= 80 && !parseIngredientLine(plain).quantity) { title = plain; return; }
    if (section === "steps" || numbered) steps.push(plain);
    else if (section === "ingredients" || (plain.length <= 80 && parseIngredientLine(plain).quantity)) ingredients.push(plain);
    else steps.push(plain);
  });
  return { title, ingredientsText: ingredients.join("\n"), instructionsText: steps.join("\n") };
}
