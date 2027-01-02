import { recordUsage } from "@/lib/usage";
import { randomBytes } from "crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { parseStores, type Section } from "@/lib/grocery";
import { DEMO_EMAIL, DEMO_HOUSEHOLD_ID } from "@/lib/constants";

// How the public demo works:
//  - "Demo template" is a hidden household with no users. It holds a saved snapshot of the
//    owner's recipes, meal plan and grocery history, taken when they press "Update the demo".
//  - "Demo Kitchen" is the household visitors actually use. Every night (and after each
//    deploy) it is wiped and re-copied from the template, so nothing a visitor does lasts.
//  - The owner's real household is only ever read, never changed.
//  - Only the food itself is copied. What the family wrote about themselves (their food
//    preferences, their notes on recipes) stays out of both the template and Demo Kitchen:
//    strangers can read everything in the demo. See DEMO_PREFS and copyContent.

export const DEMO_TEMPLATE_ID = "demo-template";
export const DEMO_NAME = "Demo Kitchen";
// AI features (imports, ideas, serving suggestions) the demo may use per day, in total.
export const DEMO_AI_DAILY_LIMIT = 20;
// For every real household. Far more than a family uses in a day.
export const HOUSEHOLD_AI_DAILY_LIMIT = 150;

// Invented answers for the demo's Settings > Food preferences. The owner's real answers are
// never copied: they can name family members and their tastes, anyone can read them in the
// demo, and they are sent along with the demo's AI requests.
export const DEMO_PREFS = {
  prefsWhoEating: "2 adults and 2 kids",
  prefsDislikes: "Medium spice. No olives or blue cheese.",
  prefsDietGoals: "Balanced dinners with plenty of vegetables. Red meat at most 2 days a week.",
  prefsCookTime: "About 45 minutes on weeknights, longer on weekends",
  prefsCuisines: "Italian, Mexican, Thai",
  prefsEquipment: "Stovetop, oven and a slow cooker",
} as const;

const TIME_ZONE = "America/Los_Angeles";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// Kept on globalThis so every route shares one copy (same reason as the database client).
type DemoState = { lastResetDay: string | null; resetting: Promise<void> | null; aiDay: string; aiUsed: Map<string, number> };
const globalForDemo = globalThis as unknown as { demoState?: DemoState };
const state: DemoState = (globalForDemo.demoState ??= { lastResetDay: null, resetting: null, aiDay: "", aiUsed: new Map() });

function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(new Date());
}

export function isDemoHousehold(householdId: string | null | undefined) {
  return householdId === DEMO_HOUSEHOLD_ID;
}

// Households nobody may join with an invite code.
export function isDemoOrTemplate(householdId: string) {
  return householdId === DEMO_HOUSEHOLD_ID || householdId === DEMO_TEMPLATE_ID;
}

// The template remembers whose content it holds, so only that household can update it.
function ownerCode(householdId: string) {
  return `TPL-${householdId}`;
}

// Call before each AI request, naming the feature (the names are in AI_LABELS in usage.ts). Returns a message to show when the household has hit
// today's limit, or null when the request may go ahead. The demo shares a small limit;
// every other household gets a generous one, so a runaway or a stranger can't run up the bill.
// Counted in memory, so it starts over on each deploy.
export function demoAiBlocked(householdId: string, feature = "other"): string | null {
  const demo = isDemoHousehold(householdId);
  const day = today();
  if (state.aiDay !== day || !(state.aiUsed instanceof Map)) {
    state.aiDay = day;
    state.aiUsed = new Map();
  }
  const used = state.aiUsed.get(householdId) ?? 0;
  if (used >= (demo ? DEMO_AI_DAILY_LIMIT : HOUSEHOLD_AI_DAILY_LIMIT)) {
    return demo
      ? "The demo has used up its AI features for today. They come back tomorrow."
      : "Your household has used today's AI features. They come back tomorrow.";
  }
  state.aiUsed.set(householdId, used + 1);
  void recordUsage(householdId, `ai:${feature}`); // for Settings > Usage; not waited for
  return null;
}

// Monday 00:00 UTC of the week a date falls in (meal plan days are stored at UTC midnight).
function weekStart(date: Date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.getTime();
}

// Replaces everything in one household with a copy of another's content. Only ever used to
// fill the demo template and Demo Kitchen, so it leaves out what is personal (see DEMO_PREFS).
// New ids are the old id plus a prefix, so links inside the demo stay the same after each reset.
async function copyContent(
  tx: Prisma.TransactionClient,
  fromId: string,
  toId: string,
  opts: { idPrefix: string; shiftMealPlanMs: number }
) {
  const newId = (id: string) => opts.idPrefix + id;

  await tx.mealPlanEntry.deleteMany({ where: { householdId: toId } });
  await tx.recipe.deleteMany({ where: { householdId: toId } });
  await tx.tag.deleteMany({ where: { householdId: toId } });
  await tx.groceryItem.deleteMany({ where: { householdId: toId } });
  await tx.archivedGroceryItem.deleteMany({ where: { householdId: toId } });
  await tx.pantryItem.deleteMany({ where: { householdId: toId } });

  const from = await tx.household.findUniqueOrThrow({ where: { id: fromId } });
  await tx.household.update({
    where: { id: toId },
    data: {
      shareEnabled: from.shareEnabled,
      // Example answers, never the source household's own.
      ...DEMO_PREFS,
      storesJson: from.storesJson,
    },
  });

  const recipes = await tx.recipe.findMany({ where: { householdId: fromId }, include: { tags: true } });
  const recipeIds = new Set(recipes.map((r) => r.id));

  // "Serve it with" ideas can point at other recipes in the box; point them at the copies.
  function remapSuggestions(json: string | null) {
    if (!json) return json;
    try {
      const list = JSON.parse(json) as { recipeId?: string | null }[];
      return JSON.stringify(
        list.map((s) => ({ ...s, recipeId: s.recipeId && recipeIds.has(s.recipeId) ? newId(s.recipeId) : null }))
      );
    } catch {
      return null;
    }
  }

  if (recipes.length > 0) {
    await tx.recipe.createMany({
      data: recipes.map(({ tags: _tags, ...r }) => ({
        ...r,
        id: newId(r.id),
        householdId: toId,
        servingSuggestionsJson: remapSuggestions(r.servingSuggestionsJson),
        // The family's own notes on a recipe are private, so they aren't copied.
        notes: null,
        // Tonight's "I'm out" swaps are not part of the recipe, so they aren't copied.
        swapsJson: null,
        swapsSavedAt: null,
        // A share link belongs to the original recipe only.
        shareToken: null,
      })),
    });
  }

  const tags = await tx.tag.findMany({ where: { householdId: fromId } });
  if (tags.length > 0) {
    await tx.tag.createMany({ data: tags.map((t) => ({ id: newId(t.id), name: t.name, householdId: toId })) });
  }
  const links = recipes.flatMap((r) => r.tags.map((t) => ({ recipeId: newId(t.recipeId), tagId: newId(t.tagId) })));
  if (links.length > 0) await tx.recipeTag.createMany({ data: links });

  const plan = await tx.mealPlanEntry.findMany({ where: { householdId: fromId } });
  if (plan.length > 0) {
    await tx.mealPlanEntry.createMany({
      data: plan.map((e) => ({
        ...e,
        id: newId(e.id),
        householdId: toId,
        recipeId: newId(e.recipeId),
        date: new Date(e.date.getTime() + opts.shiftMealPlanMs),
      })),
    });
  }

  const grocery = await tx.groceryItem.findMany({ where: { householdId: fromId } });
  if (grocery.length > 0) {
    await tx.groceryItem.createMany({
      data: grocery.map((g) => ({
        ...g,
        id: newId(g.id),
        householdId: toId,
        source: recipeIds.has(g.source) ? newId(g.source) : g.source,
        // Copies must never set off a grocery alert on the owner's phone.
        notifiedAt: g.notifiedAt ?? new Date(),
      })),
    });
  }

  const archive = await tx.archivedGroceryItem.findMany({ where: { householdId: fromId } });
  if (archive.length > 0) {
    await tx.archivedGroceryItem.createMany({
      data: archive.map((a) => ({ ...a, id: newId(a.id), householdId: toId })),
    });
  }

  const pantry = await tx.pantryItem.findMany({ where: { householdId: fromId } });
  if (pantry.length > 0) {
    await tx.pantryItem.createMany({ data: pantry.map((p) => ({ ...p, id: newId(p.id), householdId: toId })) });
  }
}

// Snapshots taken before Jan 2027 stored the owner's food preferences and recipe notes in the
// template. This takes them out of a template that still has them; on one that is already
// clean it changes nothing.
async function scrubTemplate(tx: Prisma.TransactionClient) {
  await tx.household.update({ where: { id: DEMO_TEMPLATE_ID }, data: DEMO_PREFS });
  await tx.recipe.updateMany({ where: { householdId: DEMO_TEMPLATE_ID, notes: { not: null } }, data: { notes: null } });
}

// Wipes Demo Kitchen and fills it again from the saved snapshot. Returns false when no
// snapshot has been taken yet.
export async function resetDemo(): Promise<boolean> {
  const template = await db.household.findUnique({ where: { id: DEMO_TEMPLATE_ID } });
  if (!template) return false;

  // Slide the meal plan forward by whole weeks so the demo always has a current week,
  // with each dinner still on the same weekday as in the snapshot.
  const weeks = Math.max(0, Math.round((weekStart(new Date()) - weekStart(template.createdAt)) / WEEK_MS));

  await db.$transaction(
    async (tx) => {
      await tx.household.upsert({
        where: { id: DEMO_HOUSEHOLD_ID },
        update: { name: DEMO_NAME },
        create: {
          id: DEMO_HOUSEHOLD_ID,
          name: DEMO_NAME,
          inviteCode: "DEMO-KITCHEN",
          listToken: randomBytes(18).toString("base64url"),
        },
      });
      // Only the one shared demo visitor belongs here. Sign-in for this email is
      // handled separately in lib/auth.ts (no code needed).
      await tx.user.deleteMany({ where: { householdId: DEMO_HOUSEHOLD_ID, email: { not: DEMO_EMAIL } } });
      await tx.user.upsert({
        where: { email: DEMO_EMAIL },
        update: { householdId: DEMO_HOUSEHOLD_ID, name: "Demo visitor" },
        create: { email: DEMO_EMAIL, name: "Demo visitor", householdId: DEMO_HOUSEHOLD_ID },
      });
      await scrubTemplate(tx);
      await copyContent(tx, DEMO_TEMPLATE_ID, DEMO_HOUSEHOLD_ID, { idPrefix: "demo-", shiftMealPlanMs: weeks * WEEK_MS });
    },
    { maxWait: 10_000, timeout: 60_000 }
  );
  await fillEmptyDemo();
  state.lastResetDay = today();
  return true;
}

// The snapshot may have been taken in a week with nothing planned or an empty grocery list.
// Visitors should still see what those pages are for, so gaps are filled with examples
// (dinners come from the demo's own recipes).
async function fillEmptyDemo() {
  const householdId = DEMO_HOUSEHOLD_ID;
  const todayUtc = new Date(`${today()}T00:00:00Z`);
  const monday = weekStart(todayUtc);
  const DAY = WEEK_MS / 7;

  const planned = await db.mealPlanEntry.count({
    where: { householdId, date: { gte: new Date(monday), lt: new Date(monday + WEEK_MS) } },
  });
  if (planned === 0) {
    const dinners = await db.recipe.findMany({
      where: { householdId, category: "Dinner", imageUrl: { not: null } },
      orderBy: [{ rating: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: 5,
      select: { id: true },
    });
    const todayIndex = Math.round((todayUtc.getTime() - monday) / DAY);
    const others = [0, 2, 4, 5, 1].filter((d) => d !== todayIndex).slice(0, 4);
    await db.mealPlanEntry.createMany({
      data: dinners.map((r, i) => ({
        householdId,
        recipeId: r.id,
        mealType: "Dinner",
        date: new Date(monday + (i === 0 ? todayIndex : others[i - 1]) * DAY),
      })),
    });
  }

  if ((await db.groceryItem.count({ where: { householdId } })) === 0) {
    const household = await db.household.findUnique({ where: { id: householdId }, select: { storesJson: true } });
    const stores = parseStores(household?.storesJson);
    const examples: [string, string | null, Section, number][] = [
      ["Baby spinach", null, "Produce", 0],
      ["Lemons", "4", "Produce", 0],
      ["Chicken thighs", "2 lbs", "Meat & Seafood", 0],
      ["Greek yogurt", null, "Dairy & Eggs", 0],
      ["Sourdough", null, "Bakery", 1],
      ["Olive oil", "1 bottle", "Pantry", 1],
    ];
    await db.groceryItem.createMany({
      data: examples.map(([name, quantity, section, store]) => ({
        householdId,
        name,
        quantity,
        section,
        store: (stores[store] ?? stores[0])?.id ?? "",
        notifiedAt: new Date(), // never set off an alert
      })),
    });
  }
}

// Resets the demo once per day (Pacific time), and once after each server restart.
// Cheap to call often: it only touches the database when a reset is actually due.
export async function resetDemoIfDue(): Promise<void> {
  if (state.lastResetDay === today()) return;
  if (!state.resetting) {
    state.resetting = resetDemo()
      .then(() => undefined)
      .finally(() => {
        state.resetting = null;
      });
  }
  await state.resetting;
}

export type DemoStatus = { owner: boolean; snapshotAt: string | null };

// Who may update the demo: the household whose content the snapshot holds. Before any
// snapshot exists, the first one can only be taken on a development machine, not on the live site.
export async function demoStatus(householdId: string): Promise<DemoStatus> {
  const template = await db.household.findUnique({ where: { id: DEMO_TEMPLATE_ID } });
  if (!template) return { owner: process.env.NODE_ENV !== "production" && !isDemoHousehold(householdId), snapshotAt: null };
  return { owner: template.inviteCode === ownerCode(householdId), snapshotAt: template.createdAt.toISOString() };
}

// Saves a fresh snapshot of a household's content, then rebuilds the demo from it.
export async function snapshotToDemo(sourceHouseholdId: string): Promise<void> {
  await db.$transaction(
    async (tx) => {
      await tx.household.upsert({
        where: { id: DEMO_TEMPLATE_ID },
        update: { createdAt: new Date() },
        create: { id: DEMO_TEMPLATE_ID, name: "Demo template", inviteCode: ownerCode(sourceHouseholdId) },
      });
      await copyContent(tx, sourceHouseholdId, DEMO_TEMPLATE_ID, { idPrefix: "tpl-", shiftMealPlanMs: 0 });
    },
    { maxWait: 10_000, timeout: 60_000 }
  );
  await resetDemo();
}

// Serving ideas written inside the demo are saved to the snapshot too, so each recipe's
// ideas are written once ever, not again after every nightly reset.
export async function keepDemoSuggestions(demoRecipeId: string, suggestionsJson: string) {
  if (!demoRecipeId.startsWith("demo-tpl-")) return;
  let json = suggestionsJson;
  try {
    const list = JSON.parse(suggestionsJson) as { recipeId?: string | null }[];
    json = JSON.stringify(
      list.map((s) => ({ ...s, recipeId: s.recipeId?.startsWith("demo-tpl-") ? s.recipeId.slice("demo-".length) : null }))
    );
  } catch {
    return;
  }
  await db.recipe.updateMany({
    where: { id: demoRecipeId.slice("demo-".length), householdId: DEMO_TEMPLATE_ID },
    data: { servingSuggestionsJson: json },
  });
}
