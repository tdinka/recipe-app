// "I'm out of this" swaps for a recipe. They are a temporary overlay for tonight's
// cooking: saved next to the recipe so every device in the household sees them, but
// never written into the recipe's own ingredients, and dropped when the cook taps
// "Done cooking", undoes them, or a day passes.

export interface SwapPart {
  quantity: string | null;
  unit: string | null;
  item: string;
}

export interface SwapOption {
  parts: SwapPart[];
  /** One sentence: what to do differently and how the dish changes. */
  how: string;
  /** True when every part is something the family already has in the house list. */
  onHand: boolean;
}

export interface SwapSuggestions {
  options: SwapOption[];
  /** Set when the dish still works without the ingredient; says what changes. */
  leaveOutNote: string | null;
  /** Step numbers (starting at 0) that use the ingredient. */
  steps: number[];
}

export interface ActiveSwap {
  /** The ingredient line this replaces, exactly as saved. Used to notice an edited recipe. */
  originalRaw: string;
  /** The ingredient's plain name, for "instead of butter". */
  originalItem: string;
  /** Empty when the ingredient is simply left out. */
  parts: SwapPart[];
  how: string;
  steps: number[];
}

export type ActiveSwaps = Record<number, ActiveSwap>;

const KEEP_FOR_MS = 24 * 60 * 60 * 1000;

// Turns what's stored on the recipe into the swaps that still apply: nothing once a
// day has passed, and never a swap whose ingredient line has since been edited.
export function currentSwaps(swapsJson: string | null, savedAt: Date | null, ingredients: { raw: string }[]): ActiveSwaps {
  if (!swapsJson || !savedAt || Date.now() - savedAt.getTime() > KEEP_FOR_MS) return {};
  try {
    const saved = JSON.parse(swapsJson) as ActiveSwaps;
    const swaps: ActiveSwaps = {};
    for (const [index, swap] of Object.entries(saved)) {
      if (ingredients[Number(index)]?.raw === swap.originalRaw) swaps[Number(index)] = swap;
    }
    return swaps;
  } catch {
    return {};
  }
}
