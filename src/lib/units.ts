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
  gram: "g", grams: "g", kilogram: "kg", kilograms: "kg", kgs: "kg",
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

function usVolume(ml: number): { quantity: string; unit: string } {
  if (ml < 14) {
    return { quantity: formatScaledNumber(Math.max(nearestOf(ml / 4.929, [0.25, 0.5, 0.75]), 0.25)), unit: "tsp" };
  }
  if (ml < 55) {
    return { quantity: formatScaledNumber(nearestOf(ml / 14.787, [0.5])), unit: "tbsp" };
  }
  const cups = nearestOf(ml / UNITS.cup.size, [0.25, 1 / 3, 0.5, 2 / 3, 0.75]);
  return { quantity: formatScaledNumber(cups), unit: cups > 1 ? "cups" : "cup" };
}

/**
 * One amount in the chosen system, or null when it should be shown as written
 * (already in that system, a spoon measure, "a pinch", a range like "2-3").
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
  const value = parseQuantityToNumber(quantity);
  if (value === null) return null;
  const amount = value * scale * from.size;
  if (system === "metric") {
    return from.kind === "weight" ? metricText(amount, "g", "kg") : metricText(amount, "ml", "l");
  }
  return from.kind === "weight" ? usWeight(amount) : usVolume(amount);
}

/** Older recipes were saved before "120g flour" was understood; read those lines again. */
export function reparsed<T extends { raw?: string; quantity: string | null; unit: string | null; item: string }>(ing: T): T {
  if (ing.quantity || !ing.raw) return ing;
  const again: ParsedIngredient = parseIngredientLine(ing.raw);
  return again.quantity && again.unit ? { ...ing, quantity: again.quantity, unit: again.unit, item: again.item } : ing;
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
