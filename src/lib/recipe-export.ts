import { isFavorite } from "@/lib/favorites";
import type { Recipe } from "@prisma/client";
import { startsGroup, type ParsedIngredient } from "@/lib/ingredient-parser";

// The household's whole recipe box as one web page that works on its own: readable and
// printable in any browser, with the same recipes inside as schema.org data so other
// recipe apps (and this one) have something standard to read.

type ExportRecipe = Recipe & { tags: { tag: { name: string } }[] };

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Only real web links become links; anything else in that field is left out.
const webLink = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : null);
// Uploaded photos have a made-up address that only works inside the app.
const publicImage = (url: string | null) => (url && !url.includes(".invalid/") ? webLink(url) : null);

const ingredientLine = (ing: ParsedIngredient) =>
  ing.raw?.trim() || [ing.quantity, ing.unit, ing.item].filter(Boolean).join(" ");

function schemaRecipe(r: ExportRecipe) {
  const minutes = (n: number | null) => (n ? `PT${n}M` : undefined);
  return {
    "@type": "Recipe",
    name: r.title,
    description: r.description ?? undefined,
    url: webLink(r.sourceUrl) ?? undefined,
    image: publicImage(r.imageUrl) ?? undefined,
    recipeYield: r.servings ? String(r.servings) : undefined,
    prepTime: minutes(r.prepMinutes),
    cookTime: minutes(r.cookMinutes),
    totalTime: minutes(r.totalMinutes),
    recipeCategory: r.category ?? undefined,
    recipeCuisine: r.cuisine ?? undefined,
    keywords: r.tags.map((t) => t.tag.name).join(", ") || undefined,
    recipeIngredient: (JSON.parse(r.ingredientsJson) as ParsedIngredient[]).map(ingredientLine),
    recipeInstructions: (JSON.parse(r.instructionsJson) as string[]).map((text) => ({ "@type": "HowToStep", text })),
    comment: r.notes ? { "@type": "Comment", text: r.notes } : undefined,
  };
}

function recipeHtml(r: ExportRecipe, i: number): string {
  const ingredients: ParsedIngredient[] = JSON.parse(r.ingredientsJson);
  const steps: string[] = JSON.parse(r.instructionsJson);
  const meta = [
    r.category,
    r.cuisine,
    r.servings ? `Serves ${r.servings}` : null,
    r.prepMinutes ? `Prep ${r.prepMinutes} min` : null,
    r.cookMinutes ? `Cook ${r.cookMinutes} min` : null,
    r.totalMinutes && !r.prepMinutes && !r.cookMinutes ? `${r.totalMinutes} min` : null,
    isFavorite(r) ? "Family favorite" : null,
  ].filter((m): m is string => Boolean(m));
  const source = webLink(r.sourceUrl);

  const rows = ingredients
    .map((ing, n) => {
      const heading = startsGroup(ingredients, n);
      return `${heading ? `<li class="group">${escapeHtml(heading)}</li>` : ""}<li>${escapeHtml(ingredientLine(ing))}</li>`;
    })
    .join("\n");

  return `<article id="r${i}">
<h2>${escapeHtml(r.title)}</h2>
${meta.length ? `<p class="meta">${escapeHtml(meta.join(" · "))}</p>` : ""}
${r.description ? `<p>${escapeHtml(r.description)}</p>` : ""}
${rows ? `<h3>Ingredients</h3>\n<ul>\n${rows}\n</ul>` : ""}
${steps.length ? `<h3>Steps</h3>\n<ol>\n${steps.map((s) => `<li>${escapeHtml(s)}</li>`).join("\n")}\n</ol>` : ""}
${r.notes ? `<h3>Our notes</h3>\n<p class="notes">${escapeHtml(r.notes)}</p>` : ""}
${r.tags.length ? `<p class="meta">Tags: ${escapeHtml(r.tags.map((t) => t.tag.name).join(", "))}</p>` : ""}
${source ? `<p class="meta">From <a href="${escapeHtml(source)}">${escapeHtml(source)}</a></p>` : ""}
</article>`;
}

export function exportRecipesHtml(householdName: string, recipes: ExportRecipe[], date: string): string {
  // "<" is escaped so nothing in a recipe can close the data block early.
  const data = JSON.stringify({ "@context": "https://schema.org", "@graph": recipes.map(schemaRecipe) }).replace(/</g, "\\u003c");
  const title = `${householdName} recipes`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
body { font: 17px/1.55 Georgia, serif; color: #16263B; max-width: 42rem; margin: 0 auto; padding: 2rem 1.25rem; }
h1, h2 { line-height: 1.2; }
h3 { margin-bottom: .25rem; }
article { border-top: 1px solid #C7DAE5; margin-top: 2.5rem; padding-top: 1rem; }
li { margin: .25rem 0; }
.group { list-style: none; margin: .75rem 0 .25rem -1.25rem; font-weight: bold; }
.meta { color: #4F6074; font-size: .9em; overflow-wrap: anywhere; }
.notes { white-space: pre-wrap; }
a { color: #7A2E63; }
@media print { article { break-before: page; border: 0; margin: 0; } }
</style>
<script type="application/ld+json">${data}</script>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
<p class="meta">${recipes.length} ${recipes.length === 1 ? "recipe" : "recipes"}, saved ${escapeHtml(date)}</p>
<ol>
${recipes.map((r, i) => `<li><a href="#r${i}">${escapeHtml(r.title)}</a></li>`).join("\n")}
</ol>
${recipes.map(recipeHtml).join("\n")}
</body>
</html>
`;
}
