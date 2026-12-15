// Parses a quantity string like "2", "1/2", or "1 1/2" into a number.
// Returns null for anything that isn't a clean number/fraction (e.g. "a pinch", "2-3"),
// so callers can fall back to showing the original text unscaled.
export function parseQuantityToNumber(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;

  // Mixed number: "1 1/2"
  let m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (m) {
    const whole = parseInt(m[1], 10);
    const num = parseInt(m[2], 10);
    const den = parseInt(m[3], 10);
    if (!den) return null;
    return whole + num / den;
  }

  // Simple fraction: "1/2"
  m = s.match(/^(\d+)\/(\d+)$/);
  if (m) {
    const num = parseInt(m[1], 10);
    const den = parseInt(m[2], 10);
    if (!den) return null;
    return num / den;
  }

  // Decimal or whole number: "2", "2.5"
  if (/^\d+(\.\d+)?$/.test(s)) {
    return parseFloat(s);
  }

  return null;
}

// Common cooking fractions, used to snap scaled results back to something
// a person would actually write on a recipe card instead of an ugly decimal.
const FRACTIONS: [number, string][] = [
  [1 / 8, "1/8"],
  [1 / 4, "1/4"],
  [1 / 3, "1/3"],
  [3 / 8, "3/8"],
  [1 / 2, "1/2"],
  [5 / 8, "5/8"],
  [2 / 3, "2/3"],
  [3 / 4, "3/4"],
  [7 / 8, "7/8"],
];
const SNAP_TOLERANCE = 0.04;

export function formatScaledNumber(value: number): string {
  if (value <= 0) return "0";

  const whole = Math.floor(value);
  const frac = value - whole;

  // Close enough to the next whole number — round up rather than showing e.g. "1 7/8" as "2".
  if (frac > 1 - SNAP_TOLERANCE) {
    return `${whole + 1}`;
  }
  if (frac < SNAP_TOLERANCE) {
    return `${whole}`;
  }

  let bestLabel: string | null = null;
  let bestDiff = Infinity;
  for (const [val, label] of FRACTIONS) {
    const diff = Math.abs(frac - val);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestLabel = label;
    }
  }

  if (bestLabel && bestDiff <= SNAP_TOLERANCE) {
    return whole > 0 ? `${whole} ${bestLabel}` : bestLabel;
  }

  // No clean fraction match — fall back to a trimmed decimal.
  const rounded = Math.round(value * 100) / 100;
  return rounded.toString();
}

// Scales a raw quantity string by a factor, returning the original text
// unchanged if it isn't a recognizable number (e.g. "to taste", "a pinch").
export function scaleQuantityText(raw: string, scale: number): string {
  const value = parseQuantityToNumber(raw);
  if (value !== null) return formatScaledNumber(value * scale);
  // A range like "60-80": scale both ends.
  const range = raw.match(/^(.+?)\s*[-–]\s*(.+)$/);
  if (!range) return raw;
  const low = parseQuantityToNumber(range[1]);
  const high = parseQuantityToNumber(range[2]);
  if (low === null || high === null) return raw;
  return `${formatScaledNumber(low * scale)}-${formatScaledNumber(high * scale)}`;
}

// Older imports glued "1½" into "11/2"; nobody measures eleven halves.
export function unglueFractions(text: string): string {
  return text.replace(/(^|[^\d/])([1-9])([1-7])\/([2348])(?![\d/])/g, (whole, before, n, top, bottom) =>
    Number(top) < Number(bottom) ? `${before}${n} ${top}/${bottom}` : whole
  );
}

const NUM = "\\d+(?:\\.\\d+)?(?:\\s+\\d+\\/\\d+|\\/\\d+)?(?:\\s*[-–]\\s*\\d+(?:\\.\\d+)?(?:\\s+\\d+\\/\\d+|\\/\\d+)?)?";
const MEASURE =
  "(?:grams?|gms?|g|kgs?|kilograms?|ml|millilit(?:er|re)s?|lit(?:er|re)s?|l|oz|ounces?|lbs?|pounds?|cups?|quarts?|pints?|tbsp|tablespoons?|tsp|teaspoons?|sticks?)";
const AMOUNT = `${NUM}\\s*${MEASURE}\\b\\.?`;
// The same amount said again at the start of the item: "/ 400g lentils", "(200 g) sugar", "/ 1.5 quarts (6 cups) stock".
const SECOND_AMOUNT = new RegExp(
  `^(?:\\s*\\/\\s*${AMOUNT}|\\s*\\(\\s*(?:(?:about|roughly|approx\\.?)\\s+)?${AMOUNT}(?:\\s*[;,/]\\s*${AMOUNT})*\\s*\\))+`,
  "i"
);
const MEASURED = new RegExp(`^${MEASURE}\\.?$`, "i");
// The end of a range the reader split: "1" + "to 1 1/2 pounds pasta".
const RANGE_END = new RegExp(`^to\\s+(${NUM})(?=\\s)`, "i");

/** Splits off an amount repeated in other units, so it can be scaled or dropped. */
export function splitSecondAmount(item: string, unit: string | null): { second: string; rest: string } {
  // "1 (14 oz) can" has no unit: there the 14 oz is the size of the can, which never scales.
  const second = unit && MEASURED.test(unit) ? item.match(SECOND_AMOUNT)?.[0] ?? "" : "";
  return { second, rest: item.slice(second.length) };
}

/** An ingredient's name at the chosen scale: any second amount in it grows with the first. */
export function scaleItemText(item: string, unit: string | null, scale: number): string {
  if (scale === 1) return item;
  const { second, rest } = splitSecondAmount(item, unit);
  if (second) return second.replace(new RegExp(NUM, "g"), (n) => scaleQuantityText(n, scale)) + rest;
  return unit ? item : item.replace(RANGE_END, (_, n) => `to ${scaleQuantityText(n, scale)}`);
}
