"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { DEMO_HOUSEHOLD_ID } from "@/lib/constants";
import { Icon, type IconName } from "@/components/Icon";

const links: { href: string; label: string; icon: IconName; match: string[] }[] = [
  { href: "/today", label: "Today", icon: "today", match: ["/today"] },
  { href: "/recipes", label: "Recipes", icon: "recipes", match: ["/recipes"] },
  { href: "/meal-plan", label: "Plan", icon: "plan", match: ["/meal-plan"] },
  { href: "/grocery-list", label: "Groceries", icon: "list", match: ["/grocery-list", "/list/"] },
];

export function Nav() {
  const { status, data: session } = useSession();
  const pathname = usePathname() ?? "";

  // Hide the phone tab bar while the keyboard is open, so it doesn't cover what you're typing.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const NON_TEXT = ["checkbox", "radio", "button", "submit", "reset", "range", "file", "color"];
    function isTextField(el: EventTarget | null) {
      if (!(el instanceof HTMLElement)) return false;
      if (el.isContentEditable) return true;
      if (el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
      if (el.tagName === "INPUT") return !NON_TEXT.includes((el as HTMLInputElement).type);
      return false;
    }
    function onFocusIn(e: FocusEvent) {
      if (isTextField(e.target)) setTyping(true);
    }
    function onFocusOut() {
      setTyping(false);
    }
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  if (pathname === "/login" || pathname === "/register") return null;

  const signedIn = status === "authenticated";
  const inDemo = signedIn && session?.user?.householdId === DEMO_HOUSEHOLD_ID;
  // The family's shared grocery link works without a login. Family members who
  // aren't signed in see just the list; signed-in members keep their tabs.
  if (pathname.startsWith("/list/") && !signedIn) return null;

  const isActive = (match: string[]) => match.some((m) => pathname.startsWith(m));
  // A recipe page has its own bottom bar (Start cooking, plan, groceries) in place of the tabs.
  const onRecipePage = /^\/recipes\/(?!new$|ideas$)[^/]+$/.test(pathname);
  const settingsActive = pathname.startsWith("/settings");

  return (
    <>
      {/* The household's name on a divider tab, standing on the colored line of a recipe card.
          The tab goes home (Today); Settings is the quiet icon on the right. */}
      <header className="sticky top-0 z-30 bg-linen-50">
        <div className="border-b-[3px] border-brand">
          <div className="mx-auto flex max-w-6xl items-end justify-between gap-4 px-4 pt-2 sm:px-6 md:pt-3">
            {signedIn ? (
              <Link
                href="/today"
                aria-label={`${session?.user?.householdName || "Recipe Box"}: home`}
                className="flex min-h-[42px] min-w-0 items-center rounded-t-xl bg-brand px-4 text-on-brand transition-colors hover:bg-brand-dark"
              >
                <span className="truncate font-display text-lg leading-none">{session?.user?.householdName || "Recipe Box"}</span>
              </Link>
            ) : (
              <Link href="/today" className="flex min-h-[42px] items-center rounded-t-xl bg-brand px-4 font-display text-lg leading-none text-on-brand">
                {/* Blank for the moment it takes to know who's signed in, so the name doesn't flicker. */}
                <span className={status === "loading" ? "opacity-0" : ""}>Recipe Box</span>
              </Link>
            )}

            {signedIn && (
              <>
                {/* Full links on iPad/desktop; phones use the bottom tab bar */}
                <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
                  {links.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      aria-current={isActive(link.match) ? "page" : undefined}
                      className={`flex min-h-[42px] items-center gap-2 whitespace-nowrap rounded-t-xl px-4 text-sm font-semibold transition-colors ${
                        isActive(link.match) ? "bg-white text-brand-ink" : "text-ink-light hover:bg-linen-200 hover:text-ink"
                      }`}
                    >
                      <Icon name={link.icon} size={17} />
                      {link.label}
                    </Link>
                  ))}
                </nav>
                <Link href="/recipes/new" className="btn-primary mb-1.5 hidden shrink-0 !min-h-[38px] !px-4 md:inline-flex">
                  <Icon name="plus" size={16} strokeWidth={2.2} /> Add recipe
                </Link>
                <Link
                  href="/settings"
                  aria-label="Settings"
                  title="Settings"
                  aria-current={settingsActive ? "page" : undefined}
                  className={`mb-0.5 flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl transition-colors ${
                    settingsActive ? "bg-white text-brand-ink" : "text-ink-light hover:bg-linen-200 hover:text-ink"
                  }`}
                >
                  <Icon name="settings" size={20} />
                </Link>
              </>
            )}
          </div>
        </div>
        {inDemo && (
          <p className="border-b border-mustard/30 bg-mustard-50 px-4 py-1.5 text-center text-xs text-mustard-dark">
            Public demo: try anything. It resets every night.
          </p>
        )}
      </header>

      {signedIn && !onRecipePage && (
        <nav
          aria-label="Main"
          className={`fixed inset-x-0 bottom-0 z-40 border-t border-linen-300 bg-white/95 backdrop-blur md:hidden ${typing ? "hidden" : ""}`}
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="grid grid-cols-5 items-center">
            {links.slice(0, 2).map((link) => (
              <TabLink key={link.href} {...link} active={isActive(link.match)} />
            ))}
            <Link href="/recipes/new" aria-label="Add a recipe" className="flex justify-center py-1.5">
              <span className="flex h-11 w-12 items-center justify-center rounded-xl bg-brand text-on-brand">
                <Icon name="plus" size={24} strokeWidth={2.2} />
              </span>
            </Link>
            {links.slice(2).map((link) => (
              <TabLink key={link.href} {...link} active={isActive(link.match)} />
            ))}
          </div>
        </nav>
      )}
    </>
  );
}

function TabLink({ href, label, icon, active }: { href: string; label: string; icon: IconName; active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] transition-colors ${
        active ? "font-semibold text-brand-ink" : "font-medium text-ink-light"
      }`}
    >
      <Icon name={icon} size={22} strokeWidth={active ? 2.2 : 1.8} />
      {label}
    </Link>
  );
}
