"use client";

import { useEffect, useState } from "react";
import type { UsageReport, UsageRow } from "@/lib/usage";
import { AI_LABELS } from "@/lib/usage";

function dayLabel(day: string, today: string) {
  if (day === today) return "today";
  const date = new Date(`${day}T12:00:00`);
  const days = Math.round((new Date(`${today}T12:00:00`).getTime() - date.getTime()) / 86400000);
  if (days === 1) return "yesterday";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

function aiBreakdown(byFeature: Record<string, number>) {
  return Object.entries(byFeature)
    .sort((a, b) => b[1] - a[1])
    .map(([feature, n]) => `${n} ${AI_LABELS[feature]?.[n === 1 ? 0 : 1] ?? feature}`)
    .join(", ");
}

function Household({ row, today }: { row: UsageRow; today: string }) {
  const did = [
    row.recipesAdded30 > 0 && `added ${plural(row.recipesAdded30, "recipe")}`,
    row.cooks30 > 0 && `logged ${plural(row.cooks30, "cook")}`,
  ].filter(Boolean);
  return (
    <li className="border-t border-linen-200 py-4 first:border-t-0 first:pt-0 last:pb-0">
      <p className="font-display text-lg text-ink">{row.name}</p>
      {!row.demo && (
        <p className="text-sm text-ink-light">
          {row.joined && `Joined ${new Date(row.joined).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })} · `}
          {plural(row.people, "person", "people")} · {plural(row.recipes, "recipe")}
        </p>
      )}
      <p className="mt-1.5 text-sm text-ink">
        {row.lastActive
          ? `Opened on ${row.activeDays7} of the last 7 days (${row.activeDays30} of 30). Last opened ${dayLabel(row.lastActive, today)}.`
          : "Not opened since counting began."}
      </p>
      {(did.length > 0 || row.ai30 > 0) && (
        <p className="mt-1 text-sm text-ink-light">
          In the last 30 days: {[...did, row.ai30 > 0 && `${plural(row.ai30, "AI use")} (${aiBreakdown(row.aiByFeature)})`].filter(Boolean).join(", ")}.
        </p>
      )}
    </li>
  );
}

// Shown only to the app's owner: which households come back, and how much AI they use.
export function UsageSettings() {
  const [report, setReport] = useState<UsageReport | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/usage")
      .then(async (res) => (res.ok ? setReport(await res.json()) : setFailed(true)))
      .catch(() => setFailed(true));
  }, []);

  if (failed) return <p className="text-ink-light">This page isn&apos;t available.</p>;
  if (!report) return <p className="text-ink-light">Loading…</p>;

  const real = report.rows.filter((r) => !r.demo);
  const active7 = real.filter((r) => r.activeDays7 > 0).length;
  const ai30 = report.rows.reduce((sum, r) => sum + r.ai30, 0);
  const totals: Record<string, number> = {};
  for (const r of report.rows) for (const [f, n] of Object.entries(r.aiByFeature)) totals[f] = (totals[f] ?? 0) + n;

  return (
    <div className="space-y-5">
      <div className="card p-5 sm:p-6">
        <p className="text-ink">
          {active7} of {plural(real.length, "household")} opened the app in the last 7 days.
        </p>
        <p className="mt-1 text-ink">
          {ai30 === 0 ? "No AI uses in the last 30 days." : `${plural(ai30, "AI use")} in the last 30 days: ${aiBreakdown(totals)}.`}
        </p>
        <p className="mt-3 text-sm text-ink-light">
          {report.since
            ? `Counting began on ${new Date(`${report.since}T12:00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}; nothing before that is included.`
            : "Counting has just begun, so there is nothing to show yet."}{" "}
          Only numbers are kept, never what anyone cooked or typed. Recipes and cooks are counted from when they were saved.
        </p>
      </div>
      <div className="card p-5 sm:p-6">
        <ul>
          {report.rows.map((row) => <Household key={row.id} row={row} today={report.today} />)}
        </ul>
      </div>
    </div>
  );
}
