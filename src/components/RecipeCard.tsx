import Link from "next/link";
import Image from "next/image";
import { proxiedImageUrl } from "@/lib/image-proxy";
import { PinButton } from "@/components/PinButton";
import { Icon } from "@/components/Icon";
import { prettyMinutes } from "@/lib/display";

export interface RecipeCardData {
  id: string;
  title: string;
  imageUrl: string | null;
  category: string | null;
  cuisine: string | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  totalMinutes: number | null;
  servings?: number | null;
  tags: string[];
  pinned: boolean;
  aiGenerated?: boolean;
  rating?: number | null;
}

// onPinChange is only passed in the household's own recipe box; without it the
// card has no pin button.
export function RecipeCard({
  recipe,
  onPinChange,
}: {
  recipe: RecipeCardData;
  onPinChange?: (pinned: boolean) => void;
}) {
  const splitTime = (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0);
  const totalTime = splitTime > 0 ? splitTime : recipe.totalMinutes;

  const meta = [recipe.category, totalTime ? prettyMinutes(totalTime) : null].filter(Boolean).join(" · ");

  return (
    // The pin button sits beside the link, not inside it, so tapping it doesn't open the recipe.
    <div className="relative h-full">
      <Link href={`/recipes/${recipe.id}`} className="group block h-full rounded-card bg-white p-1.5 pb-3 shadow-card">
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-md bg-linen-200">
          {recipe.imageUrl ? (
            <Image
              src={proxiedImageUrl(recipe.imageUrl)}
              alt=""
              fill
              sizes="(max-width: 640px) 50vw, 300px"
              className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              unoptimized
            />
          ) : (
            <div className="flex h-full items-center justify-center font-display text-4xl text-linen-400">
              {recipe.title.slice(0, 1).toUpperCase()}
            </div>
          )}
          {recipe.rating === 1 && (
            <span
              className="absolute bottom-2 left-2 rounded-md bg-white p-1.5 text-brand shadow-sm"
              title="Family favorite"
              aria-label="Family favorite"
            >
              <Icon name="heart" size={14} filled />
            </span>
          )}
        </div>
        <h3 className="mx-1.5 mt-2 line-clamp-2 font-display text-[17px] leading-snug text-ink">{recipe.title}</h3>
        {(meta || recipe.aiGenerated) && (
          <p className="mx-1.5 mt-0.5 text-xs text-ink-light">
            {meta}
            {recipe.aiGenerated && <span className="text-mustard-dark">{meta ? " · " : ""}Untested</span>}
          </p>
        )}
      </Link>
      {onPinChange && (
        <div className="absolute right-3 top-3">
          <PinButton key={String(recipe.pinned)} recipeId={recipe.id} pinned={recipe.pinned} onChange={onPinChange} variant="overlay" />
        </div>
      )}
    </div>
  );
}
