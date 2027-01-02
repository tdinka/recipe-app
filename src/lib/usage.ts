import { db } from "@/lib/db";

// Usage counts: which households come back, and how much AI they use. Only numbers are
// kept (see UsageDay in the schema). Shown to the app's owner in Settings > Usage.

const TIME_ZONE = "America/Los_Angeles";

export function usageDay(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(date);
}

// Adds one to today's count. Never throws: counting must not break the thing being counted.
export async function recordUsage(householdId: string, kind: string): Promise<void> {
  const day = usageDay();
  try {
    await db.usageDay.upsert({
      where: { householdId_day_kind: { householdId, day, kind } },
      create: { householdId, day, kind, count: 1 },
      update: { count: { increment: 1 } },
    });
  } catch (err) {
    console.error("Usage count failed", err);
  }
}

// What each AI feature is called in the report: one, and more than one.
export const AI_LABELS: Record<string, [string, string]> = {
  "import-text": ["recipe read from text", "recipes read from text"],
  "import-photo": ["recipe read from a photo", "recipes read from a photo"],
  "find-original": ["search for the original recipe", "searches for the original recipe"],
  ideas: ["\"What can I make?\" request", "\"What can I make?\" requests"],
  "ideas-write": ["idea recipe written", "idea recipes written"],
  "serve-with": ["serving suggestion", "serving suggestions"],
  swap: ["ingredient swap", "ingredient swaps"],
  "grocery-import": ["grocery list read", "grocery lists read"],
  other: ["other", "other"],
};

export type UsageRow = {
  id: string;
  name: string;
  demo: boolean;
  joined: string | null;
  people: number;
  recipes: number;
  recipesAdded30: number;
  cooks30: number;
  activeDays7: number;
  activeDays30: number;
  lastActive: string | null;
  ai30: number;
  aiByFeature: Record<string, number>;
};

export type UsageReport = { today: string; since: string | null; rows: UsageRow[] };

// The last 30 days, one row per household. `skip` leaves households out (the demo's hidden
// template); `demoId` is only labeled, because demo visits are worth seeing.
export async function usageReport(demoId: string, skip: string[]): Promise<UsageReport> {
  const now = new Date();
  const today = usageDay(now);
  const daysAgo = (n: number) => new Date(now.getTime() - n * 24 * 60 * 60 * 1000);
  const from30 = usageDay(daysAgo(29));
  const from7 = usageDay(daysAgo(6));

  const [households, usage, first, added, cooks] = await Promise.all([
    db.household.findMany({
      where: { id: { notIn: skip } },
      select: { id: true, name: true, createdAt: true, _count: { select: { users: true, recipes: true } } },
    }),
    db.usageDay.findMany({ where: { day: { gte: from30 }, householdId: { notIn: skip } } }),
    db.usageDay.findFirst({ orderBy: { day: "asc" }, select: { day: true } }),
    db.recipe.groupBy({ by: ["householdId"], where: { createdAt: { gte: daysAgo(30) } }, _count: true }),
    db.cookLog.groupBy({ by: ["householdId"], where: { createdAt: { gte: daysAgo(30) } }, _count: true }),
  ]);

  const rows = new Map<string, UsageRow>();
  for (const h of households) {
    const demo = h.id === demoId;
    rows.set(h.id, {
      id: h.id,
      name: demo ? "Public demo (visitors)" : h.name,
      demo,
      joined: demo ? null : h.createdAt.toISOString(),
      people: h._count.users,
      recipes: h._count.recipes,
      // The demo's recipes are re-copied every night, so "added" would only count the copying.
      recipesAdded30: demo ? 0 : added.find((a) => a.householdId === h.id)?._count ?? 0,
      cooks30: cooks.find((c) => c.householdId === h.id)?._count ?? 0,
      activeDays7: 0,
      activeDays30: 0,
      lastActive: null,
      ai30: 0,
      aiByFeature: {},
    });
  }

  for (const u of usage) {
    const row = rows.get(u.householdId);
    if (!row) continue; // a household that has since been deleted
    if (u.kind === "open") {
      row.activeDays30 += 1;
      if (u.day >= from7) row.activeDays7 += 1;
      if (!row.lastActive || u.day > row.lastActive) row.lastActive = u.day;
    } else if (u.kind.startsWith("ai:")) {
      const feature = u.kind.slice(3);
      row.ai30 += u.count;
      row.aiByFeature[feature] = (row.aiByFeature[feature] ?? 0) + u.count;
    }
  }

  const sorted = Array.from(rows.values()).sort(
    (a, b) => (b.lastActive ?? "").localeCompare(a.lastActive ?? "") || b.activeDays30 - a.activeDays30 || a.name.localeCompare(b.name)
  );
  return { today, since: first?.day ?? null, rows: sorted };
}
