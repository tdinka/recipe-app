import Link from "next/link";
import Image from "next/image";
import { proxiedImageUrl } from "@/lib/image-proxy";
import { HeartButton } from "@/components/HeartButton";
import { Icon } from "@/components/Icon";
import { prettyMinutes, shortTitle } from "@/lib/display";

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
  aiGenerated?: boolean;
  rating?: number | null;
}

// onFavorite is passed in the recipe box, where the heart can be tapped. Elsewhere the card
// only shows a heart on favorites. hideCategory: inside a category's drawer it goes without saying.
export function RecipeCard({
  recipe,
  onFavorite,
  hideCategory = false,
}: {
  recipe: RecipeCardData;
  onFavorite?: (favorite: boolean) => void;
  hideCategory?: boolean;
}) {
  const splitTime = (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0);
  const totalTime = splitTime > 0 ? splitTime : recipe.totalMinutes;

  const meta = [hideCategory ? null : recipe.category, totalTime ? prettyMinutes(totalTime) : null].filter(Boolean).join(" · ");

  return (
    // The heart sits beside the link, not inside it, so tapping it doesn't open the recipe.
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
        </div>
        <h3 title={recipe.title} className="mx-1.5 mt-2 line-clamp-2 font-display text-[17px] leading-snug text-ink">{shortTitle(recipe.title)}</h3>
        {(meta || recipe.aiGenerated) && (
          <p className="mx-1.5 mt-0.5 text-xs text-ink-light">
            {meta}
            {recipe.aiGenerated && <span className="text-mustard-dark">{meta ? " · " : ""}Untested</span>}
          </p>
        )}
      </Link>
      {onFavorite ? (
        <div className="absolute right-3 top-3">
          <HeartButton recipeId={recipe.id} title={recipe.title} favorite={recipe.rating === 1} onChange={onFavorite} />
        </div>
      ) : (
        recipe.rating === 1 && (
          <span role="img" aria-label="A favorite" className="pointer-events-none absolute right-3 top-3 rounded-md bg-white p-1.5 text-brand shadow-sm">
            <Icon name="heart" size={14} filled />
          </span>
        )
      )}
    </div>
  );
}
