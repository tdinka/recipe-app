// One heart. A recipe is a favorite when the family loved it (rating 1) or, from before the
// heart replaced pins on Dec 15, 2026, when it was pinned to the top of the box.
type Marks = { rating: number | null; pinnedAt: Date | null };

export function isFavorite(r: Marks): boolean {
  return r.rating === 1 || (r.pinnedAt !== null && r.rating !== -1);
}

/** The rating every screen should use: 1 for a favorite, -1 for "not again", otherwise null. */
export function shownRating(r: Marks): 1 | -1 | null {
  if (isFavorite(r)) return 1;
  return r.rating === -1 ? -1 : null;
}
