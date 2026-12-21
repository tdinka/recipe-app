import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { proxiedImageUrl } from "@/lib/image-proxy";
import type { ParsedIngredient } from "@/lib/ingredient-parser";
import { SharedRecipeView } from "@/components/SharedRecipeView";

// One shared recipe. Shows nothing else from the household, not even its name.
const load = cache((token: string) =>
  db.recipe.findFirst({ where: { shareToken: token }, include: { tags: { include: { tag: true } } } })
);

// Gives the link a title and picture when it's sent in a message.
export async function generateMetadata({ params }: { params: { token: string } }): Promise<Metadata> {
  const recipe = await load(params.token);
  if (!recipe) return { robots: { index: false } };
  const description = recipe.description || "A recipe shared with you.";
  return {
    metadataBase: new URL(process.env.NEXTAUTH_URL || "http://localhost:3000"),
    title: recipe.title,
    description,
    robots: { index: false },
    openGraph: { title: recipe.title, description, images: recipe.imageUrl ? [proxiedImageUrl(recipe.imageUrl)] : [] },
  };
}

export default async function SharedSingleRecipe({ params }: { params: { token: string } }) {
  const recipe = await load(params.token);
  if (!recipe) notFound();

  const ingredients: ParsedIngredient[] = JSON.parse(recipe.ingredientsJson);
  const instructions: string[] = JSON.parse(recipe.instructionsJson);

  return (
    <div className="mx-auto max-w-3xl">
      <SharedRecipeView
        title={recipe.title}
        description={recipe.description}
        imageUrl={recipe.imageUrl}
        imageAttributionName={recipe.imageAttributionName}
        imageAttributionUrl={recipe.imageAttributionUrl}
        category={recipe.category}
        cuisine={recipe.cuisine}
        servings={recipe.servings}
        displayTotal={(recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0) || recipe.totalMinutes}
        tags={recipe.tags.map((t) => t.tag.name)}
        ingredients={ingredients}
        instructions={instructions}
        sourceUrl={recipe.sourceUrl}
      />
    </div>
  );
}
