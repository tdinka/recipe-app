import { db } from "@/lib/db";
import { notFound } from "next/navigation";
import { proxiedImageUrl } from "@/lib/image-proxy";
import { prettyMinutes } from "@/lib/display";
import Link from "next/link";

export default async function SharedRecipeBox({
  params,
}: {
  params: { token: string };
}) {
  const household = await db.household.findUnique({
    where: { shareToken: params.token },
    include: { recipes: { orderBy: { title: "asc" } } },
  });

  if (!household || !household.shareEnabled) notFound();

  const count = household.recipes.length;

  return (
    <div>
      <h1 className="page-title">{household.name}</h1>
      <p className="mt-1 text-ink-light">
        {count} {count === 1 ? "recipe" : "recipes"} shared with you
      </p>
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
        {household.recipes.map((r) => {
          const minutes = (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0) || r.totalMinutes;
          const meta = [r.category, minutes ? prettyMinutes(minutes) : null].filter(Boolean).join(" · ");
          return (
            <Link key={r.id} href={`/share/${params.token}/${r.id}`} className="card p-1.5 pb-3">
              <div className="aspect-[4/3] w-full overflow-hidden rounded-md bg-linen-200">
                {r.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={proxiedImageUrl(r.imageUrl)} alt="" loading="lazy" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center font-display text-4xl text-linen-400">
                    {r.title.slice(0, 1).toUpperCase()}
                  </div>
                )}
              </div>
              <h2 className="mx-1.5 mt-2 line-clamp-2 text-[17px] leading-snug text-ink">{r.title}</h2>
              {meta && <p className="mx-1.5 mt-0.5 text-xs text-ink-light">{meta}</p>}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
