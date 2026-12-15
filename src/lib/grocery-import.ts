import { z } from "zod";
import { NO_STORE, SECTIONS, guessSection, isSection, type Section, type Store } from "@/lib/grocery";

// Reads a shopping request someone texted ("can you grab milk, 2 avocados and
// TP from Costco?"), pasted as text or sent as screenshots, and turns it into
// list items. Nothing is saved here: the result is shown for review first.

export interface ImportedItem {
  name: string;
  quantity: string | null;
  store: string;
  // "message": the sender named the store. "usual": where the family bought it
  // last time. "default": neither, so it went to the default store.
  storeFrom: "message" | "usual" | "default";
  section: Section;
  // True when the reader had to guess (blurry text, unclear store, etc.).
  unsure: boolean;
  note: string | null;
}

export interface KnownItem {
  name: string;
  store: string;
  section: string;
}

export interface ImportImage {
  mediaType: string;
  data: string; // base64
}

export class GroceryImportError extends Error {}

const MODEL = "claude-sonnet-5";
const MAX_ITEMS = 60;
const MAX_KNOWN = 150;

const SYSTEM_PROMPT = `You turn a family's shopping request into grocery list items. The request is a text message, a pasted note, or screenshots of a text conversation. Accuracy matters more than anything else: the person shopping will buy exactly what you return.

WHAT COUNTS AS AN ITEM
- Include every product someone asks to buy, once each. Never skip one and never add one that isn't asked for.
- Leave out everything that isn't a product to buy: greetings, thanks, emojis, sender names, timestamps, "Delivered"/"Read" labels, phone status bars, keyboard, and any other app chrome in a screenshot.
- If a later message changes an earlier one ("actually skip the bread", "make it 3 instead"), return the final version only.
- Split combined requests into separate items: "milk and eggs" is two items. Keep one item when the words describe a single product: "mac and cheese", "half and half", "salt and vinegar chips", "peanut butter and jelly sandwiches".
- Only split where the sender separated things: a comma, "and", "plus", a new line, a bullet, or a new message. Words that run together with nothing between them are one product, even when each could be a product by itself: "olive tapenade hummus" is one item (a hummus flavor), and so is "chicken apple sausage". In a screenshot, text wrapping onto the next line inside a message bubble is not a separator.
- If alternatives are given ("chicken thighs or drumsticks"), return one item whose name keeps the choice ("Chicken thighs or drumsticks").
- If the request contains no shopping items at all, return an empty list.

NAME
- Use the sender's own words for the product, including brand, flavor, variety, and type ("Fage 2% plain Greek yogurt", "low-sodium soy sauce", "the big bag of frozen blueberries" becomes "Frozen blueberries" with quantity "1 big bag").
- Capitalize the first letter only, unless a word is a brand or proper name. Fix obvious typos and expand common texting shorthand (tp = toilet paper, pb = peanut butter, oj = orange juice, evoo = extra-virgin olive oil, tj's = Trader Joe's). If you are not sure what a shorthand or misspelling means, keep it as written and mark the item unsure.
- Do not put the quantity or the store in the name.
- Never drop a detail the sender gave: "2% milk" stays "2% milk" and "Fage Greek yogurt" keeps the brand, even if the family's history only has "Milk" or "Greek yogurt".
- If the family has bought exactly this product before (see the list provided), use the name from their list so it matches their history. Only do this when nothing the sender specified is lost and nothing is added: "milk" is not automatically "Oat milk", and "2% milk" is not "Milk".

QUANTITY
- Copy the amount exactly as requested, as a short string: "2", "1 dozen", "3 lb", "2 bags", "1 gallon", "a few", "1 large jar". Turn number words into digits ("two" becomes "2", "a couple" becomes "2").
- Package size belongs in the quantity too ("2 x 28 oz cans", "1 half gallon").
- If no amount is given, the quantity is null. Never invent an amount, and do not use "1" for a plain singular like "a loaf of bread" (use "1 loaf") or "bread" (use null).

{{STORE_RULES}}

SECTION
- Pick the grocery section where the item is found in a supermarket. If the family has bought it before, use the section from their list, unless that section is "Other" and a real section fits.

UNSURE
- Set unsure to true whenever you had to guess: text that is cut off, blurry, or ambiguous; an unclear abbreviation; an unclear store; a quantity that could attach to more than one item. Give the reason in a few plain words in the note. Otherwise unsure is false and note is null.`;

const buildTool = (storeIds: string[]) => ({
  name: "save_grocery_items",
  description: "Record the grocery items found in the shopping request.",
  input_schema: {
    type: "object",
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string", description: "The product, without quantity or store." },
            quantity: { type: ["string", "null"], description: "Amount as requested, or null if none was given." },
            store: { type: ["string", "null"], enum: [...storeIds, null], description: "Only when the request names a store for this item. Otherwise null." },
            section: { type: "string", enum: [...SECTIONS] },
            unsure: { type: "boolean" },
            note: { type: ["string", "null"], description: "Why this item is unsure, in a few words. Null otherwise." },
          },
          required: ["name", "quantity", "store", "section", "unsure", "note"],
        },
      },
    },
    required: ["items"],
  },
});

function storeRules(stores: Store[]): string {
  if (stores.length === 0) {
    return `STORE
- This family doesn't sort its list by store. The store is always null. If the request names a store, ignore it; do not put it in the name.`;
  }
  return `STORE
- The family's stores are: ${stores.map((s) => `"${s.id}" (${s.label})`).join(", ")}.
- If the request names a store for an item, use it. A store mentioned as a heading or lead-in ("From Costco:", "at TJ's can you get...", "Costco run: ...") applies to every item that follows until another store is named. A store mentioned at the end ("...from Trader Joe's") applies to the items in that sentence or list.
- If no store is named for an item, the store is null. Do not guess a store from the kind of product or from the family's history.
- If a store is named that isn't one of the family's stores (for example Target or Whole Foods), the store is null, mark the item unsure, and say which store was named in the note.`;
}

const outputSchema = z.object({
  items: z.array(
    z.object({
      name: z.string(),
      quantity: z.string().nullable().optional(),
      store: z.string().nullable().optional(),
      section: z.string().optional(),
      unsure: z.boolean().optional(),
      note: z.string().nullable().optional(),
    })
  ),
});

function knownItemsBlock(known: KnownItem[]): string {
  if (known.length === 0) return "The family has no purchase history yet.";
  const lines = known
    .slice(0, MAX_KNOWN)
    .map((k) => `- ${k.name} | section: ${k.section}`);
  return `Items this family has bought before (name | section):\n${lines.join("\n")}`;
}

export async function extractGroceryItems(input: {
  text?: string;
  images?: ImportImage[];
  known: KnownItem[];
  stores: Store[];
}): Promise<ImportedItem[]> {
  const storeIds = input.stores.map((s) => s.id);
  const tool = buildTool(storeIds);
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new GroceryImportError("Reading lists isn't set up yet (the Anthropic key is missing).");

  const text = input.text?.trim() ?? "";
  const images = input.images ?? [];

  const content: unknown[] = images.map((img) => ({
    type: "image",
    source: { type: "base64", media_type: img.mediaType, data: img.data },
  }));
  const parts = [knownItemsBlock(input.known)];
  if (images.length > 0) {
    parts.push(
      images.length === 1
        ? "The screenshot above shows the shopping request."
        : "The screenshots above show the shopping request, in order."
    );
  }
  if (text) parts.push(`Shopping request text:\n<request>\n${text}\n</request>`);
  parts.push("Record every item to buy with save_grocery_items.");
  content.push({ type: "text", text: parts.join("\n\n") });

  let res: Response;
  try {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4000,
        system: SYSTEM_PROMPT.replace("{{STORE_RULES}}", storeRules(input.stores)),
        tools: [tool],
        tool_choice: { type: "tool", name: tool.name },
        messages: [{ role: "user", content }],
      }),
      signal: AbortSignal.timeout(50000),
    });
  } catch {
    throw new GroceryImportError("Couldn't reach the reading service. Check your connection and try again.");
  }

  if (!res.ok) {
    const detail = (await res.json().catch(() => null))?.error?.message;
    console.error("grocery import error", res.status, detail);
    throw new GroceryImportError(`The reading service returned an error (HTTP ${res.status}). Try again.`);
  }

  const json = await res.json();
  const block = (json?.content ?? []).find((b: { type: string }) => b.type === "tool_use");
  const parsed = outputSchema.safeParse(block?.input);
  if (!parsed.success) throw new GroceryImportError("Couldn't read that. Try again, or paste the text instead.");
  if (json?.stop_reason === "max_tokens") {
    throw new GroceryImportError("That list is too long to read in one go. Try it in two parts.");
  }

  // When the message doesn't name a store, use where the family bought that exact item before.
  const usualStore = new Map<string, string>();
  for (const k of input.known) {
    const key = k.name.trim().toLowerCase();
    if (!usualStore.has(key) && storeIds.includes(k.store)) {
      usualStore.set(key, k.store);
    }
  }

  return parsed.data.items
    .map((item) => {
      const name = item.name.trim().replace(/\s+/g, " ").slice(0, 120);
      const named = item.store && storeIds.includes(item.store) ? item.store : null;
      const usual = usualStore.get(name.toLowerCase()) ?? null;
      const store = named ?? usual ?? storeIds[0] ?? NO_STORE;
      const storeFrom: ImportedItem["storeFrom"] = named ? "message" : usual ? "usual" : "default";
      const picked = item.section && isSection(item.section) ? item.section : "Other";
      const section = picked === "Other" ? guessSection(name) : picked;
      return {
        name,
        quantity: item.quantity?.trim().slice(0, 60) || null,
        store,
        storeFrom,
        section,
        unsure: item.unsure ?? false,
        note: item.note?.trim().slice(0, 140) || null,
      };
    })
    .filter((item) => item.name.length > 0)
    .slice(0, MAX_ITEMS);
}
