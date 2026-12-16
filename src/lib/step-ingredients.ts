// Works out which ingredients a step uses, so cook mode can show their amounts beside it.
// A wrong amount is worse than none: when a step's wording could mean two different
// ingredients ("the oil", with olive and sesame oil on the list), nothing is shown for it.

// Words that describe an ingredient or how it's cut, rather than name it.
const DESCRIBING = new Set(
  ("a an the of for to and or optional garnishing taste about plus more extra each such as your favorite optional divided " +
    "fresh freshly dried ground whole large medium small thin thick thinly finely roughly coarsely chopped minced diced sliced grated shredded " +
    "crushed peeled melted softened cold warm hot room temperature boneless skinless skin-on bone-in lean raw cooked uncooked frozen thawed " +
    "unsalted salted kosher fine coarse flaky sea table all-purpose all purpose plain extra-virgin virgin light dark pure organic low-sodium " +
    "reduced-sodium low-fat full-fat nonfat heavy packed heaping level good quality store-bought homemade ripe juicy roasted toasted choice extract " +
    "clove cloves rib ribs stalk stalks sprig sprigs leaf leaves bunch head heads piece pieces stick sticks can cans jar package bag handful pinch dash " +
    "cup cups tbsp tsp tablespoon tablespoons teaspoon teaspoons oz ounce ounces lb lbs pound pounds g gram grams ml inch").split(" "),
);
const MEATS = new Set(["chicken", "beef", "pork", "turkey", "lamb", "salmon", "shrimp", "sausage", "bacon", "fish", "steak", "tofu"]);
const NOT_MEAT = /\b(broth|stock|bouillon|seasoning|fat|sauce|powder|base)\b/;

function singular(word: string): string {
  if (/(ss|us|is)$/.test(word) || word.length < 4) return word;
  if (/ies$/.test(word)) return word.replace(/ies$/, "y");
  if (/(oes|ches|shes|sses)$/.test(word)) return word.slice(0, -2);
  if (/leaves$/.test(word)) return "leaf";
  return word.replace(/s$/, "");
}

const words = (text: string) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[’']s\b/g, "").replace(/[^a-z\s-]/g, " ").split(/\s+/).map((w) => w.replace(/^-+|-+$/g, "")).filter(Boolean);

// Different ways of writing the same thing, evened out in both the list and the steps.
const sameName = (text: string) =>
  text
    .replace(/\bcayenne pepper\b/g, "cayenne")
    .replace(/\bpanko (bread ?crumb|crumb)s?\b/g, "panko")
    .replace(/\b(parmesan|ricotta|mozzarella|cheddar|feta|parmigiano-reggiano|gruyere|pecorino) cheese\b/g, "$1");

/** The names an ingredient line goes by: "Salt and pepper, to taste" is ["salt"], ["pepper"]. */
function namesOf(item: string): string[][] {
  if (/:\s*$/.test(item)) return []; // a heading, not an ingredient
  // "Boneless, skinless chicken": the first part that names something.
  const parts = item.replace(/\([^)]*\)?/g, " ").split(/,|;| - | – /);
  const main = parts.find((part) => words(part).some((w) => !DESCRIBING.has(w))) ?? "";
  return main
    .split(/\s+(?:and|or|plus)\s+|\s*[&/+]\s*/i)
    .map((part) => words(part).filter((w) => !DESCRIBING.has(w)).map(singular))
    .map((name) => sameName(name.join(" ")).split(" ").filter(Boolean))
    .filter((name) => name.length > 0);
}

/**
 * Where each ingredient is first used: one list of ingredient positions per step.
 * Amounts are for the whole recipe, so an ingredient isn't repeated at later steps
 * ("return the chicken to the pan"); those used again are in `usedAgain`.
 */
export function ingredientsByStep(ingredients: { item: string; group?: string | null }[], steps: string[]) {
  const seen = new Set<number>();
  const usedAgain = new Set<number>();
  const firstUse = mentionsByStep(ingredients, steps).map((used) =>
    used.filter((i) => {
      if (seen.has(i)) usedAgain.add(i);
      const first = !seen.has(i);
      seen.add(i);
      return first;
    }),
  );
  return { firstUse, usedAgain };
}

/** For each step, every ingredient it mentions, in the recipe's order. */
function mentionsByStep(ingredients: { item: string; group?: string | null }[], steps: string[]): number[][] {
  const names = ingredients.flatMap(({ item }, index) => namesOf(item).map((name) => ({ index, name, key: name.join(" ") })));
  const byLength = [...names].sort((a, b) => b.name.length - a.name.length);

  return steps.map((step) => {
    const found = new Set<number>();
    // Kept as one spaced-out string, so a matched phrase can be taken out of it:
    // once "garlic powder" is matched, "garlic" no longer is. Commas stay as breaks.
    let text = ` ${step
      .split(/[.,;:()!?]/)
      .map((part) => sameName(words(part).map(singular).join(" ")))
      .join(" | ")} `
      .replace(/ garlic bread /g, " | ")
      // "the flour mixture" and "cream the butter" aren't ingredients going in.
      .replace(/ (\S+ )?\S+ (mixture|mix) /g, " | ")
      .replace(/ cream (the|together|butter|until) /g, " | $1 ")
      .replace(/ (pasta|boiling|salted|cooking|starchy|ice|cold|simmering) (\S+ )?water /g, " | ");
    const has = (phrase: string) => text.includes(` ${phrase} `);
    const takeOut = (phrase: string) => { text = text.split(` ${phrase} `).join(" | "); };

    // 1. The whole name, longest first.
    for (const key of new Set(byLength.map((n) => n.key))) {
      if (!has(key)) continue;
      names.filter((n) => n.key === key).forEach((n) => found.add(n.index));
      takeOut(key);
    }
    // 2. Meat by its short name: "add the chicken" for chicken thighs, never the broth.
    for (const meat of MEATS) {
      if (!has(meat) || NOT_MEAT.test(text.split(` ${meat} `)[1]?.split(" ")[0] ?? "")) continue;
      const cuts = names.filter((n) => n.name.includes(meat) && !NOT_MEAT.test(n.key));
      if (new Set(cuts.map((n) => n.key)).size === 1) cuts.forEach((n) => found.add(n.index));
      takeOut(meat);
    }
    // 3. The last word of the name ("the flour" for bread flour), if only one ingredient ends that way.
    for (const last of new Set(names.filter((n) => n.name.length > 1).map((n) => n.name[n.name.length - 1]))) {
      if (!has(last)) continue;
      const ending = names.filter((n) => n.name[n.name.length - 1] === last);
      if (new Set(ending.map((n) => n.key)).size !== 1) continue;
      // "Salt and pepper" never means a bell pepper.
      if (last === "pepper" && !/\b(black|white)\b/.test(ending[0].key)) continue;
      ending.forEach((n) => found.add(n.index));
    }
    // "Butter and both sugars"
    if (/\bsugars\b/i.test(step)) names.filter((n) => n.name[n.name.length - 1] === "sugar").forEach((n) => found.add(n.index));

    // Salt listed under both "Meatballs" and "Sauce": keep the one from the part this step is
    // making, judged by the step's other ingredients. If that doesn't settle it, show neither:
    // two amounts of sugar side by side could both end up in the bowl.
    const all = Array.from(found).sort((a, b) => a - b);
    const keyOf = (i: number) => Array.from(new Set(names.filter((n) => n.index === i).map((n) => n.key))).join("+");
    const groupOf = (i: number) => ingredients[i].group ?? null;
    const twins = (i: number) => all.filter((j) => j !== i && keyOf(j) === keyOf(i));
    const clues = all.filter((i) => twins(i).length === 0).map(groupOf);
    const score = (i: number) => clues.filter((g) => g === groupOf(i)).length;
    return all.filter((i) => twins(i).every((j) => score(i) > score(j)));
  });
}
