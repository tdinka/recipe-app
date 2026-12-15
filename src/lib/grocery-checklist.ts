import { combineQuantities, genericIngredientName, guessSection, type Section } from "@/lib/grocery";
import type { ParsedIngredient } from "@/lib/ingredient-parser";
import { formatScaledNumber, parseQuantityToNumber, scaleQuantityText, splitSecondAmount } from "@/lib/scale-quantity";
import { reparsed } from "@/lib/units";

// Turns the ingredients of one recipe, or of a week of planned meals, into a
// shopping checklist: one line per product, with what the family already has unticked.

export type ChecklistStatus = "needed" | "on-list" | "pantry" | "basic";

export interface ChecklistItem {
  name: string;
  /** What goes on the grocery list: "3", "2 lb". Empty for cups and spoons, which nobody shops by. */
  quantity: string | null;
  /** What the recipes call for, in full: "2 cups + 1 tbsp". Shown, not saved. */
  amount: string | null;
  section: Section;
  recipes: string[];
  status: ChecklistStatus;
  /** The pantry item that matches, or comes close. */
  pantryItem: string | null;
}

export interface ChecklistRecipe {
  title: string;
  scale: number;
  ingredients: ParsedIngredient[];
}

const UNIT_NAMES: Record<string, string> = {
  pound: "lb", pounds: "lb", lbs: "lb", lb: "lb",
  ounce: "oz", ounces: "oz", oz: "oz",
  gram: "g", grams: "g", gm: "g", gms: "g", gr: "g", g: "g",
  kilogram: "kg", kilograms: "kg", kgs: "kg", kg: "kg",
  cup: "cup", cups: "cup", c: "cup",
  tablespoon: "tbsp", tablespoons: "tbsp", tbsp: "tbsp", tbsps: "tbsp",
  teaspoon: "tsp", teaspoons: "tsp", tsp: "tsp", tsps: "tsp",
};
const SHOPPING_WEIGHTS = new Set(["lb", "oz", "g", "kg"]);
const CONTAINER_UNIT = /^(cans?|tins?|jars?|packages?|pkg|bags?|box(es)?|bottles?|cartons?|containers?|tubs?)$/i;
const BUNCH_UNIT = /^(bunch(es)?|heads?)$/i;

function unitName(unit: string | null): string {
  const u = (unit ?? "").trim().toLowerCase().replace(/\.$/, "");
  return UNIT_NAMES[u] ?? u;
}

// Amounts the ingredient reader leaves on the name: "c. flour", "cloves garlic",
// "stalks celery", "to 1 1/2 pounds pasta". Nobody shops by the stalk or sprig.
const LEFTOVER_UNIT =
  /^(?:(?:small|medium|large)\s+)?(?:to\s+([\d\s/.]+?)\s+)?(c|cups?|pounds?|lbs?|ounces?|oz|tablespoons?|tbsp|teaspoons?|tsp|cloves?|stalks?|ribs?|sprigs?|pods?|pieces?)\.?\s+(?!of\s+\w+$)/i;
// What a bare number means for things recipes count in pieces: "3 garlic" is 3 cloves.
const COUNTED_IN: Record<string, string> = { garlic: "clove", celery: "stalk", ginger: "piece", "bay leaf": "leaf" };

function amountOf(ing: ParsedIngredient): { quantity: string | null; unit: string } {
  if (ing.unit || !ing.quantity) return { quantity: ing.quantity, unit: unitName(ing.unit) };
  const left = ing.item.match(LEFTOVER_UNIT);
  if (!left) return { quantity: ing.quantity, unit: "" };
  return {
    quantity: left[1] ? `${ing.quantity}-${left[1].trim()}` : ing.quantity,
    unit: unitName(left[2]).replace(/^(clove|stalk|rib|sprig|pod|piece)s$/, "$1"),
  };
}

// "tomatoes" and "tomato", "berries" and "berry" are the same product.
function singular(word: string): string {
  if (word.length < 4 || /(ss|us|is)$/.test(word)) return word;
  if (word.endsWith("leaves")) return `${word.slice(0, -6)}leaf`;
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(oes|shes|ches|xes)$/.test(word)) return word.slice(0, -2);
  return word.endsWith("s") ? word.slice(0, -1) : word;
}

const FILLER = new Set([
  "a", "an", "of", "the", "half", "one", "two", "three", "four", "five", "six", "some",
  "can", "canned", "tin", "jar", "bag", "box", "bottle", "package", "carton", "good", "quality", "organic",
]);

const PASTA_SHAPES = new Set([
  "spaghetti", "penne", "rigatoni", "fettuccine", "linguine", "bucatini", "macaroni", "tagliatelle", "fusilli", "lasagna", "orzo",
]);
const isCanned = (name: string) => /^(can|tin|jar) of\b|^canned\b/i.test(name);

function productWords(name: string): string[] {
  const words = name
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^\p{L}\p{N}'&\s]/gu, " ")
    .replace(/\b(parmesan|mozzarella|feta|ricotta|cheddar) cheese\b/, "$1")
    .replace(/\bcelery (ribs?|stalks?)\b/, "celery")
    .replace(/\bgreen onions?\b/, "scallion")
    .replace(/(?<!\bbay) leaves\b/, "")
    .split(/\s+/)
    .map(singular)
    .filter((w) => w && !FILLER.has(w) && !/^\d/.test(w));
  // "Spaghetti noodles" is spaghetti, but "egg noodles" aren't eggs.
  return words.some((w) => PASTA_SHAPES.has(w)) ? words.filter((w) => w !== "noodle" && w !== "pasta") : words;
}

const keyOf = (name: string) => productWords(name).sort().join(" ");

const BASIC_WORDS = new Set([
  "salt", "pepper", "black", "ground", "freshly", "kosher", "sea", "table", "fine", "coarse", "flaky",
  "cracked", "diamond", "crystal", "morton", "and", "&", "each", "to", "taste",
]);
function isBasic(name: string): boolean {
  const words = name.toLowerCase().split(/\s+/);
  return words.every((w) => BASIC_WORDS.has(w)) && words.some((w) => w === "salt" || w === "pepper" || w === "diamond");
}

// Parts of something you buy whole.
function asSold(name: string): string {
  if (/^egg (yolks?|whites?)$/i.test(name)) return "Eggs";
  return name.replace(/^(lemon|lime|orange) (wedges?|slices?|peel)$/i, "$1");
}

// Lines that aren't something to buy: "For garnishing:", "OR", water and ice.
function notAProduct(ing: ParsedIngredient, name: string): boolean {
  const text = ing.item.trim();
  if (!text || /:$/.test(text) || /^(or|and|optional)$/i.test(text)) return true;
  return /^((ice|cold|warm|hot|boiling|lukewarm|tap|pasta|cooking)\s+)*(water|ice|ice cubes?)$/i.test(name);
}

interface Line {
  name: string;
  amounts: { value: number | null; text: string; unit: string }[];
  shopping: { value: number | null; text: string; unit: string }[];
  recipes: string[];
}

function addAmounts(list: Line["amounts"]): string | null {
  const merged: Line["amounts"] = [];
  for (const a of list) {
    const same = merged.find((m) => m.unit === a.unit && m.value !== null && a.value !== null);
    if (same) {
      same.value = same.value! + a.value!;
      const text = formatScaledNumber(same.value);
      same.text = text.includes(".") ? formatScaledNumber(Math.round(same.value * 4) / 4) : text; // "1 1/2", not "1.58"
    } else merged.push({ ...a });
  }
  const label = ({ text, unit }: Line["amounts"][number]) => {
    const one = /^(1|\d\/\d)$/.test(text);
    const plural = !one && /^(cup|clove|stalk|rib|sprig|pod|piece|leaf)$/.test(unit);
    return `${text} ${plural ? (unit === "leaf" ? "leaves" : `${unit}s`) : unit}`.trim();
  };
  return merged.map(label).reduce<string | null>((all, part) => combineQuantities(all, part), null);
}

export function buildChecklist(
  recipes: ChecklistRecipe[],
  have: { onList: string[]; pantry: string[] }
): ChecklistItem[] {
  const lines = new Map<string, Line>();

  for (const recipe of recipes) {
    for (const raw of recipe.ingredients) {
      const read = reparsed(raw);
      const ing = { ...read, item: splitSecondAmount(read.item, read.unit).rest.trim() };
      const { quantity, unit } = amountOf(ing);
      const container = CONTAINER_UNIT.test(unit);
      // Keep containers in the name: "cans" + "black beans" is "Can of black beans".
      const name = asSold(genericIngredientName(container ? `${unit} ${ing.item}` : ing.item));
      if (notAProduct(ing, name)) continue;

      const product = keyOf(name) || name.toLowerCase();
      const key = isCanned(name) ? `canned:${product}` : product; // a can of corn isn't fresh corn
      const line = lines.get(key) ?? { name, amounts: [], shopping: [], recipes: [] };
      lines.set(key, line);
      if (/s$/.test(name) && !/s$/.test(line.name)) line.name = name; // "Eggs" reads better than "Egg"
      if (!line.recipes.includes(recipe.title)) line.recipes.push(recipe.title);

      if (quantity) {
        const text = scaleQuantityText(quantity, recipe.scale);
        const amount = { value: parseQuantityToNumber(text), text, unit: container ? "" : unit || COUNTED_IN[product] || "" };
        line.amounts.push(amount);
        if (!amount.unit || SHOPPING_WEIGHTS.has(unit) || BUNCH_UNIT.test(unit)) line.shopping.push(amount);
      }
    }
  }

  const describe = (name: string) => ({ name, key: keyOf(name), words: productWords(name), canned: isCanned(name) });
  const listed = have.onList.map(describe);
  const pantry = have.pantry.map(describe);

  return Array.from(lines.values()).map((line) => {
    const wanted = describe(line.name);
    // "Black beans" covers "Can of black beans", but "Corn" might not be a can of corn.
    const same = (h: typeof wanted) => h.key === wanted.key && (h.canned === wanted.canned || wanted.words.length > 1);
    // "Jasmine rice" might do for "rice", so a near match is mentioned and the item stays ticked.
    const close = (h: typeof wanted) =>
      h.words.length > 0 &&
      h.words[h.words.length - 1] === wanted.words[wanted.words.length - 1] &&
      (h.words.every((w) => wanted.words.includes(w)) || wanted.words.every((w) => h.words.includes(w)));

    const inPantry = pantry.find(same);
    const status: ChecklistStatus = listed.some(same) ? "on-list" : inPantry ? "pantry" : isBasic(line.name) ? "basic" : "needed";
    return {
      name: line.name.slice(0, 120),
      quantity: addAmounts(line.shopping)?.slice(0, 60) ?? null, // the list's own limit
      amount: addAmounts(line.amounts),
      section: guessSection(line.name),
      recipes: line.recipes,
      status,
      pantryItem: status === "pantry" ? inPantry!.name : status === "needed" ? pantry.find(close)?.name ?? null : null,
    };
  });
}
