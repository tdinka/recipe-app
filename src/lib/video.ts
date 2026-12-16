// Recipes saved from a video: works out, from the recipe's link, how to show that video.

export interface RecipeVideoInfo {
  site: "YouTube" | "TikTok" | "Instagram";
  // The address of the site's own small player, or null when the video can only be linked to.
  embedUrl: string | null;
  // Tall (phone) videos get a tall player.
  tall: boolean;
}

export function videoFrom(sourceUrl: string | null): RecipeVideoInfo | null {
  if (!sourceUrl) return null;
  let url: URL;
  try {
    url = new URL(sourceUrl);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, "");

  if (host === "youtube.com" || host === "youtu.be") {
    const short = url.pathname.match(/^\/shorts\/([\w-]{11})(?:\/|$)/);
    const id =
      short?.[1] ??
      (host === "youtu.be" ? url.pathname.slice(1, 12) : url.searchParams.get("v") ?? url.pathname.match(/^\/(?:embed|live)\/([\w-]{11})/)?.[1]);
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    return { site: "YouTube", embedUrl: `https://www.youtube-nocookie.com/embed/${id}?playsinline=1&rel=0`, tall: !!short };
  }

  // TikTok's player only shows an ad for its app (tried Dec 16, 2026), so it's always a link.
  if (host === "tiktok.com" || host === "vm.tiktok.com" || host === "vt.tiktok.com") {
    return url.pathname.length > 1 ? { site: "TikTok", embedUrl: null, tall: true } : null;
  }

  // Instagram lets only some videos play elsewhere, and refuses to tell our server which,
  // so these are links too: better than a player that is usually just a cover or an error.
  if (host === "instagram.com") {
    return /\/(?:reels?|p|tv)\/[\w-]{5,40}(?:\/|$)/.test(url.pathname) ? { site: "Instagram", embedUrl: null, tall: true } : null;
  }

  return null;
}
