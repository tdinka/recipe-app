// Small touches applied only when text is shown. Saved recipes are never changed by these.

const GLYPHS: Record<string, string> = {
  "1/2": "½", "1/3": "⅓", "2/3": "⅔", "1/4": "¼", "3/4": "¾", "1/8": "⅛", "3/8": "⅜", "5/8": "⅝", "7/8": "⅞",
};
const FRACTION = /(?<![\d/.])(\d\/\d)(?![\d/])/g;

/** An amount on its own: "1 1/2" becomes "1½". */
export function prettyQuantity(quantity: string): string {
  return prettyText(quantity).replace(/(\d)\s+([½⅓⅔¼¾⅛⅜⅝⅞])/g, "$1$2");
}

/** Fractions inside a sentence. Spaces stay, because "2 1/2-inch pieces" can mean two pieces. */
export function prettyText(text: string): string {
  return text.replace(FRACTION, (f) => GLYPHS[f] ?? f);
}

/** "45 min", "1 hr", "1 hr 15 min". */
export function prettyMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} hr` : null, rest || !hours ? `${rest} min` : null].filter(Boolean).join(" ");
}

const SHORT_UNITS: Record<string, string> = {
  teaspoon: "tsp", teaspoons: "tsp", tablespoon: "tbsp", tablespoons: "tbsp",
  ounce: "oz", ounces: "oz", pound: "lb", pounds: "lb", gram: "g", grams: "g",
};

/** "tablespoons" becomes "tbsp", so amounts line up in a narrow column. */
export function shortUnit(unit: string): string {
  return SHORT_UNITS[unit.toLowerCase()] ?? unit;
}

/**
 * A shorter name for cards and lists: no "(with Sauce!)", "The BEST" or "Recipe".
 * The full title still shows on the recipe itself.
 */
export function shortTitle(title: string): string {
  const noAside = title.replace(/\s*[([][^)\]]*[)\]]?\s*$/, "").trim() || title;
  const trimmed = noAside
    .replace(/^(the\s+)?(very\s+)?best(\s+ever)?\s+/i, "")
    .replace(/\s+recipe$/i, "")
    .trim();
  // "The Best Meatball Recipe" would leave just "Meatball", so one-word results keep the longer name.
  return trimmed.includes(" ") ? trimmed.charAt(0).toUpperCase() + trimmed.slice(1) : noAside;
}
