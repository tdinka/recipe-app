"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { DEMO_HOUSEHOLD_ID } from "@/lib/constants";

type IconName = "today" | "recipes" | "plan" | "grocery" | "settings" | "plus";

const links: { href: string; label: string; icon: IconName; match: string[] }[] = [
  { href: "/today", label: "Today", icon: "today", match: ["/today"] },
  { href: "/recipes", label: "Recipes", icon: "recipes", match: ["/recipes"] },
  { href: "/meal-plan", label: "Plan", icon: "plan", match: ["/meal-plan"] },
  { href: "/grocery-list", label: "Groceries", icon: "grocery", match: ["/grocery-list", "/list/"] },
];

function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  const props = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  if (name === "today") {
    return (
      <svg {...props}>
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5 9.5V21h14V9.5" />
        <path d="M9.5 21v-6h5v6" />
      </svg>
    );
  }
  if (name === "recipes") {
    return (
      <svg {...props}>
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </svg>
    );
  }
  if (name === "plan") {
    return (
      <svg {...props}>
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
    );
  }
  if (name === "grocery") {
    return (
      <svg {...props}>
        <circle cx="9" cy="21" r="1" />
        <circle cx="20" cy="21" r="1" />
        <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
      </svg>
    );
  }
  if (name === "plus") {
    return (
      <svg {...props} strokeWidth={2.2}>
        <line x1="12" y1="5" x2="12" y2="19" />
        <line x1="5" y1="12" x2="19" y2="12" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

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
  const settingsActive = pathname.startsWith("/settings");

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-linen-300/70 bg-linen-50/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6 md:py-3">
          <Link href="/today" className="shrink-0 whitespace-nowrap font-display text-xl text-ink">
            Recipe Box
          </Link>

          {signedIn && (
            <>
              {/* Full links on iPad/desktop; phones use the bottom tab bar */}
              <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
                {links.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    aria-current={isActive(link.match) ? "page" : undefined}
                    className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                      isActive(link.match) ? "bg-ink text-white" : "text-ink-light hover:bg-linen-200 hover:text-ink"
                    }`}
                  >
                    {link.label}
                  </Link>
                ))}
              </nav>
              <div className="flex items-center gap-1">
                <Link href="/recipes/new" className="btn-primary hidden !min-h-[40px] md:inline-flex">
                  <Icon name="plus" size={16} /> Add recipe
                </Link>
                <Link
                  href="/settings"
                  aria-label="Settings"
                  aria-current={settingsActive ? "page" : undefined}
                  className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-linen-200 ${
                    settingsActive ? "bg-linen-200 text-ink" : "text-ink-light"
                  }`}
                >
                  <Icon name="settings" />
                </Link>
              </div>
            </>
          )}
        </div>
        {inDemo && (
          <p className="border-t border-mustard/30 bg-mustard-50 px-4 py-1.5 text-center text-xs text-mustard-dark">
            You're in the public demo. Try anything: changes are wiped every night.
          </p>
        )}
      </header>

      {signedIn && (
        <nav
          aria-label="Main"
          className={`fixed inset-x-0 bottom-0 z-40 border-t border-linen-300/70 bg-white/95 backdrop-blur md:hidden ${typing ? "hidden" : ""}`}
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="grid grid-cols-5 items-center">
            {links.slice(0, 2).map((link) => (
              <TabLink key={link.href} {...link} active={isActive(link.match)} />
            ))}
            <Link href="/recipes/new" aria-label="Add a recipe" className="flex justify-center py-1.5">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brick text-white shadow-card">
                <Icon name="plus" size={24} />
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
      className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition-colors ${
        active ? "text-ink" : "text-ink-light/80"
      }`}
    >
      <span className={`flex h-7 w-12 items-center justify-center rounded-full ${active ? "bg-linen-200" : ""}`}>
        <Icon name={icon} />
      </span>
      {label}
    </Link>
  );
}
