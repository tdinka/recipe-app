"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

// Opening a page from far down another one (a link at the bottom of Today) left the new page
// scrolled down by the same amount in some browsers: the page arrives short, then its list
// loads and the browser holds its place among the new content. A page opened by a link starts
// at the top; going back keeps the place the browser remembers.
export function StartAtTop() {
  const pathname = usePathname();
  const goingBack = useRef(false);
  const first = useRef(true);

  useEffect(() => {
    // Cleared again shortly after, so a back step that stays on the same page (the Recipes tabs)
    // doesn't excuse the next link.
    const onBack = () => {
      goingBack.current = true;
      setTimeout(() => { goingBack.current = false; }, 1000);
    };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (goingBack.current) { goingBack.current = false; return; }
    if (!window.location.hash) window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}
