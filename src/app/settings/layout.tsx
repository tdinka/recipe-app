"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { Icon } from "@/components/Icon";
import { DEMO_HOUSEHOLD_ID } from "@/lib/constants";
import { SETTINGS_GROUPS } from "@/lib/settings-sections";

// On a phone, Settings is a menu and each topic is its own page. On a computer the
// menu stays on the left, with Household open until something else is picked.
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: session } = useSession();
  const isDemo = session?.user?.householdId === DEMO_HOUSEHOLD_ID;
  const [ownsDemo, setOwnsDemo] = useState(false);
  const open = pathname.split("/")[2] ?? null;
  const current = SETTINGS_GROUPS.flatMap((g) => g.sections).find((s) => s.id === (open ?? "household"));

  useEffect(() => {
    fetch("/api/demo/snapshot")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => setOwnsDemo(Boolean(json?.owner)))
      .catch(() => {});
  }, []);

  const shown = (id: string) => (id === "demo" || id === "usage" ? ownsDemo && !isDemo : id === "alerts" ? !isDemo : true);

  return (
    <div className="mx-auto max-w-2xl lg:max-w-none">
      <h1 className={`page-title ${open ? "hidden lg:block" : ""}`}>Settings</h1>
      <div className="lg:mt-6 lg:grid lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        <nav aria-label="Settings" className={`mt-5 space-y-5 lg:mt-0 ${open ? "hidden lg:block" : ""}`}>
          {SETTINGS_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="mb-1.5 text-sm font-semibold text-ink-light">{group.label}</p>
              <ul className="card divide-y divide-linen-300 overflow-hidden">
                {group.sections.filter((s) => shown(s.id)).map((s) => (
                  <li key={s.id}>
                    <Link
                      href={`/settings/${s.id}`}
                      aria-current={s.id === open ? "page" : undefined}
                      className={`flex min-h-[60px] items-center gap-3 px-4 py-2.5 transition-colors hover:bg-linen-100 ${
                        s.id === current?.id ? "lg:bg-brand-50" : ""
                      }`}
                    >
                      <Icon name={s.icon} size={20} className="text-brand-ink" />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium leading-snug text-ink">{s.title}</span>
                        <span className="block text-xs text-ink-light">{s.hint}</span>
                      </span>
                      <span aria-hidden="true" className="text-ink-light lg:hidden">›</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 truncate text-sm text-ink-light">
              {isDemo ? "Signed in to the public demo" : session?.user?.email ?? ""}
            </p>
            <button type="button" onClick={() => signOut({ callbackUrl: "/login" })} className="btn-ghost shrink-0">
              Sign out
            </button>
          </div>
        </nav>

        <section className={open ? "" : "hidden lg:block"}>
          <Link href="/settings" className="inline-flex min-h-[36px] items-center text-sm font-medium text-ink-light hover:text-ink lg:hidden">
            ← Settings
          </Link>
          {current && <h2 className="mb-4 font-display text-[1.75rem] leading-tight text-ink">{current.title}</h2>}
          {children}
        </section>
      </div>
    </div>
  );
}
