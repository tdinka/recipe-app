import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sendPushToHousehold } from "@/lib/push";
import { DEMO_HOUSEHOLD_ID } from "@/lib/constants";
import { DEMO_TEMPLATE_ID, resetDemoIfDue } from "@/lib/demo";

export const dynamic = "force-dynamic";

// Wait for this many quiet minutes after the last addition before alerting...
const QUIET_MINUTES = 20;
// ...but never hold an item longer than this.
const MAX_WAIT_MINUTES = 60;
// How many item names to list before saying "and N more".
const MAX_NAMES = 6;

async function run(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // This runs every few minutes, so it doubles as the demo's nightly wipe-and-refill.
  try {
    await resetDemoIfDue();
  } catch (err) {
    console.error("Demo reset failed", err);
  }

  const pending = await db.groceryItem.findMany({
    // Items added in the public demo are never announced.
    where: { notifiedAt: null, householdId: { notIn: [DEMO_HOUSEHOLD_ID, DEMO_TEMPLATE_ID] } },
    orderBy: { createdAt: "asc" },
    include: { household: { select: { listToken: true } } },
  });

  if (pending.length === 0) {
    return NextResponse.json({ status: "nothing new" });
  }

  // Each household gets its own alert, sent only to its own devices, so one family's
  // items and secret list link never reach another family's phone.
  const byHousehold = new Map<string, typeof pending>();
  for (const item of pending) {
    const group = byHousehold.get(item.householdId);
    if (group) group.push(item);
    else byHousehold.set(item.householdId, [item]);
  }

  const now = Date.now();
  let households = 0;
  let items = 0;
  let devices = 0;
  let waiting = 0;

  for (const [householdId, group] of byHousehold) {
    // The quiet-time rule is judged per household (the group is oldest first).
    const quietFor = (now - group[group.length - 1].createdAt.getTime()) / 60000;
    const waitingFor = (now - group[0].createdAt.getTime()) / 60000;
    if (quietFor < QUIET_MINUTES && waitingFor < MAX_WAIT_MINUTES) {
      waiting += group.length;
      continue;
    }

    const count = group.length;
    const shown = group
      .slice(0, MAX_NAMES)
      .map((item) => item.name)
      .join(", ");
    const extra = count - MAX_NAMES;
    const token = group[0].household.listToken;

    devices += await sendPushToHousehold(householdId, {
      title: `🛒 ${count} new item${count === 1 ? "" : "s"} on the grocery list`,
      body: extra > 0 ? `${shown}, and ${extra} more` : shown,
      url: token ? `/list/${token}` : "/",
    });

    // Mark these items as announced so they're never included in another alert.
    await db.groceryItem.updateMany({
      where: { id: { in: group.map((item) => item.id) } },
      data: { notifiedAt: new Date() },
    });
    households++;
    items += count;
  }

  if (households === 0) {
    return NextResponse.json({ status: "waiting", pending: waiting });
  }
  return NextResponse.json({ status: "sent", households, items, devices, waiting });
}

export const GET = run;
export const POST = run;
