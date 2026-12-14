import { parseIngredientLine, type ParsedIngredient } from "@/lib/ingredient-parser";
import { formatScaledNumber, parseQuantityToNumber } from "@/lib/scale-quantity";

// Showing a recipe's amounts in metric or US units. Nothing saved is changed:
// this only affects what is shown on the recipe page and in cook mode.
export type UnitSystem = "original" | "metric" | "us";

export const UNIT_SYSTEMS: { id: UnitSystem; label: string }[] = [
  { id: "original", label: "As written" },
  { id: "metric", label: "Metric" },
  { id: "us", label: "US" },
];

type Kind = "weight" | "volume";
// Each unit in grams (weight) or millilitres (volume).
const UNITS: Record<string, { kind: Kind; system: "metric" | "us"; size: number }> = {
  mg: { kind: "weight", system: "metric", size: 0.001 },
  g: { kind: "weight", system: "metric", size: 1 },
  kg: { kind: "weight", system: "metric", size: 1000 },
  oz: { kind: "weight", system: "us", size: 28.3495 },
  lb: { kind: "weight", system: "us", size: 453.592 },
  ml: { kind: "volume", system: "metric", size: 1 },
  cl: { kind: "volume", system: "metric", size: 10 },
  dl: { kind: "volume", system: "metric", size: 100 },
  l: { kind: "volume", system: "metric", size: 1000 },
  cup: { kind: "volume", system: "us", size: 236.588 },
  pint: { kind: "volume", system: "us", size: 473.176 },
  quart: { kind: "volume", system: "us", size: 946.353 },
  gallon: { kind: "volume", system: "us", size: 3785.41 },
};

const ALIASES: Record<string, string> = {
  gram: "g", grams: "g", gm: "g", gms: "g", gr: "g", kilogram: "kg", kilograms: "kg", kgs: "kg",
  ounce: "oz", ounces: "oz", pound: "lb", pounds: "lb", lbs: "lb",
  milliliter: "ml", milliliters: "ml", millilitre: "ml", millilitres: "ml",
  liter: "l", liters: "l", litre: "l", litres: "l",
  cups: "cup", pints: "pint", quarts: "quart", gallons: "gallon",
};

function unitKey(unit: string): string {
  const u = unit.toLowerCase().replace(/\./g, "");
  return ALIASES[u] ?? u;
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

// Kitchen-friendly rounding: nobody weighs 113.4 g.
function metricText(amount: number, small: string, big: string): { quantity: string; unit: string } {
  if (amount >= 1000) {
    return { quantity: String(Math.round(amount / 10) / 100), unit: big };
  }
  const rounded = amount >= 20 ? roundTo(amount, 5) : amount >= 3 ? Math.round(amount) : Math.round(amount * 10) / 10;
  return { quantity: String(rounded), unit: small };
}

// Nearest amount a measuring cup or spoon can actually measure.
function nearestOf(value: number, steps: number[]): number {
  const whole = Math.floor(value);
  let best = whole;
  for (const step of [...steps, 1]) {
    if (Math.abs(whole + step - value) < Math.abs(best - value)) best = whole + step;
  }
  return best;
}

function usWeight(grams: number): { quantity: string; unit: string } {
  const ounces = grams / UNITS.oz.size;
  if (ounces >= 16) {
    return { quantity: formatScaledNumber(nearestOf(ounces / 16, [0.25, 0.5, 0.75])), unit: "lb" };
  }
  const rounded = ounces < 1 ? Math.round(ounces * 10) / 10 : nearestOf(ounces, [0.25, 0.5, 0.75]);
  return { quantity: ounces < 1 ? String(rounded || 0.1) : formatScaledNumber(rounded), unit: "oz" };
}

const CUP_STEPS = [0.25, 1 / 3, 0.5, 2 / 3, 0.75];

// `plain` keeps it to one measure (used for ranges, where "a + b - c + d" would be unreadable).
function usVolume(ml: number, plain = false): { quantity: string; unit: string } {
  if (ml < 14) {
    return { quantity: formatScaledNumber(Math.max(nearestOf(ml / 4.929, [0.25, 0.5, 0.75]), 0.25)), unit: "tsp" };
  }
  if (ml < 55) {
    return { quantity: formatScaledNumber(nearestOf(ml / 14.787, [0.5])), unit: "tbsp" };
  }
  const cups = nearestOf(ml / UNITS.cup.size, CUP_STEPS);
  const cupText = (n: number) => ({ quantity: formatScaledNumber(n), unit: n > 1 ? "cups" : "cup" });
  // Close enough to a measuring cup (within half a tablespoon, or 6%).
  const off = Math.abs(cups * UNITS.cup.size - ml);
  if (plain || off <= Math.max(7.5, ml * 0.06)) return cupText(cups);
  // In between two cup sizes: the cup below, plus tablespoons ("3/4 cup + 1 1/2 tbsp").
  const exact = ml / UNITS.cup.size;
  const whole = Math.floor(exact);
  const below = whole + Math.max(0, ...CUP_STEPS.filter((step) => whole + step <= exact));
  const spoons = Math.round(((ml - below * UNITS.cup.size) / 14.787) * 2) / 2;
  if (below === 0 || spoons === 0) return cupText(cups);
  const base = cupText(below);
  return { quantity: `${base.quantity} ${base.unit} + ${formatScaledNumber(spoons)}`, unit: "tbsp" };
}

/**
 * One amount in the chosen system, or null when it should be shown as written
 * (already in that system, a spoon measure, "a pinch").
 * `scale` is the recipe's ½×/1×/2× setting.
 */
export function convertMeasure(
  quantity: string | null,
  unit: string | null,
  system: UnitSystem,
  scale = 1
): { quantity: string; unit: string } | null {
  if (system === "original" || !quantity || !unit) return null;
  const from = UNITS[unitKey(unit)];
  if (!from || from.system === system) return null;
  const one = (text: string, plain = false) => {
    const value = parseQuantityToNumber(text.trim());
    if (value === null) return null;
    const amount = value * scale * from.size;
    if (system === "metric") {
      return from.kind === "weight" ? metricText(amount, "g", "kg") : metricText(amount, "ml", "l");
    }
    return from.kind === "weight" ? usWeight(amount) : usVolume(amount, plain);
  };
  // A range like "60-80" (ml): convert both ends.
  const range = quantity.match(/^(.+?)\s*[-–]\s*(.+)$/);
  if (range) {
    const low = one(range[1], true);
    const high = one(range[2], true);
    if (!low || !high) return null;
    if (low.quantity === high.quantity && low.unit === high.unit) return high;
    const sameUnit = low.unit.replace(/s$/, "") === high.unit.replace(/s$/, "");
    return { quantity: sameUnit ? `${low.quantity}-${high.quantity}` : `${low.quantity} ${low.unit} - ${high.quantity}`, unit: high.unit };
  }
  return one(quantity);
}

/** Recipes saved before a way of writing amounts was understood are read again for display. */
export function reparsed<T extends { raw?: string; quantity: string | null; unit: string | null; item: string }>(ing: T): T {
  if (!ing.raw) return ing;
  const again: ParsedIngredient = parseIngredientLine(ing.raw);
  // No amount or unit was found when it was saved ("220gm sugar", "190 gm flour").
  if ((!ing.quantity || !ing.unit) && again.quantity && again.unit) {
    return { ...ing, quantity: again.quantity, unit: again.unit, item: again.item };
  }
  // "60 ml of orange juice" was saved with the "of" still on the item.
  return ing.unit && /^of\s/i.test(ing.item) ? { ...ing, item: ing.item.replace(/^of\s+/i, "") } : ing;
}

const TEMPERATURE = /(\d{2,3})\s*(?:°\s*|º\s*|degrees?\s+|deg\.?\s+)(c|f|celsius|centigrade|fahrenheit)\b|\b(\d{3})\s?([CF])\b/gi;

/** Oven temperatures in a step, in the chosen system: "180°C" <-> "350°F". */
export function convertTemperatures(text: string, system: UnitSystem): string {
  if (system === "original") return text;
  // A step that already gives the temperature both ways is left alone.
  const wanted = system === "metric" ? "c" : "f";
  for (const m of text.matchAll(TEMPERATURE)) {
    if (String(m[2] ?? m[4]).toLowerCase().startsWith(wanted)) return text;
  }
  return text.replace(TEMPERATURE, (whole, n1, u1, n2, u2) => {
    const value = Number(n1 ?? n2);
    const isCelsius = String(u1 ?? u2).toLowerCase().startsWith("c");
    if (system === "metric") {
      return isCelsius ? whole : `${roundTo(((value - 32) * 5) / 9, 5)}°C`;
    }
    return isCelsius ? `${roundTo((value * 9) / 5 + 32, 25)}°F` : whole;
  });
}
