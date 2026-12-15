"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const OPTIONS = [
  { href: "/login", title: "Sign in", hint: "I have an account" },
  { href: "/register", title: "Create an account", hint: "I'm new here" },
] as const;

// The two ways in, side by side with equal weight, at the top of both pages.
const EMAIL_KEY = "recipe-box-auth-email";

/** The email typed on the other tab, so switching doesn't mean typing it again. */
export function takeTypedEmail(): string {
  const email = window.sessionStorage.getItem(EMAIL_KEY) ?? "";
  window.sessionStorage.removeItem(EMAIL_KEY);
  return email;
}

export function AuthTabs({ current, email }: { current: "/login" | "/register"; email: string }) {
  // Keep "?callbackUrl=…" when switching, so signing in still returns to the page
  // that asked for it. Read directly because of the useSearchParams issue on Next 14.2.
  const [search, setSearch] = useState("");
  useEffect(() => setSearch(window.location.search), []);

  return (
    <nav aria-label="Sign in or create an account" className="mt-6 grid grid-cols-2 gap-1 rounded-2xl bg-linen-200 p-1">
      {OPTIONS.map(({ href, title, hint }) => {
        const active = href === current;
        return (
          <Link
            key={href}
            href={href + search}
            replace
            onClick={() => { if (email && !active) window.sessionStorage.setItem(EMAIL_KEY, email); }}
            aria-current={active ? "page" : undefined}
            className={`rounded-xl px-2 py-2.5 text-center ${active ? "bg-white shadow-sm" : "hover:bg-white/50"}`}
          >
            <span className="block text-sm font-semibold text-ink">{title}</span>
            <span className="mt-0.5 block text-xs text-ink-light">{hint}</span>
          </Link>
        );
      })}
    </nav>
  );
}
