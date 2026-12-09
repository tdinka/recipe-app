// "I'm out of this" swaps for a recipe. They are a temporary overlay for tonight's
// cooking: kept in this browser only, never written to the saved recipe, and dropped
// when the cook taps "Done cooking", undoes them, or a day passes.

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
const key = (recipeId: string) => `recipeSwaps:v1:${recipeId}`;

// Returns tonight's swaps for a recipe, minus any that no longer match its ingredient list.
export function loadSwaps(recipeId: string, ingredients: { raw: string }[]): ActiveSwaps {
  try {
    const saved = JSON.parse(window.localStorage.getItem(key(recipeId)) ?? "null") as { savedAt: number; swaps: ActiveSwaps } | null;
    if (!saved || Date.now() - saved.savedAt > KEEP_FOR_MS) {
      window.localStorage.removeItem(key(recipeId));
      return {};
    }
    const swaps: ActiveSwaps = {};
    for (const [index, swap] of Object.entries(saved.swaps)) {
      if (ingredients[Number(index)]?.raw === swap.originalRaw) swaps[Number(index)] = swap;
    }
    return swaps;
  } catch {
    return {};
  }
}

export function saveSwaps(recipeId: string, swaps: ActiveSwaps) {
  try {
    if (Object.keys(swaps).length === 0) window.localStorage.removeItem(key(recipeId));
    else window.localStorage.setItem(key(recipeId), JSON.stringify({ savedAt: Date.now(), swaps }));
  } catch {
    // Private browsing or full storage: the swap still works until the page is closed.
  }
}
