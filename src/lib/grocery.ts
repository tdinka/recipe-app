// Shared grocery list settings: stores, sections, and a quick keyword-based
// section guesser. (Claude takes over sorting later; this stays as the fallback.)

// Each household keeps its own list of grocery stores (Settings > Grocery stores).
// A household with no stores gets one plain list with no store tabs.
export interface Store {
  id: string;
  label: string;
}

export const NO_STORE = "";
export const MAX_STORES = 8;
export const MAX_STORE_NAME = 30;

/** Reads Household.storesJson. Anything malformed counts as "no stores". */
export function parseStores(json: string | null | undefined): Store[] {
  if (!json) return [];
  try {
    const raw: unknown = JSON.parse(json);
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const stores: Store[] = [];
    for (const s of raw) {
      const id = typeof s?.id === "string" ? s.id : "";
      const label = typeof s?.label === "string" ? s.label.trim() : "";
      if (!id || !label || seen.has(id)) continue;
      seen.add(id);
      stores.push({ id, label });
    }
    return stores.slice(0, MAX_STORES);
  } catch {
    return [];
  }
}

/** A short id for a new store name that isn't already taken ("Trader Joe's" becomes "traderjoes"). */
export function newStoreId(label: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 24) || "store";
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}${n}`;
  return id;
}

/** The store an item counts under: its own if the household still has it, otherwise none. */
export function storeOrNone(store: string | null | undefined, stores: Store[]): string {
  return store && stores.some((s) => s.id === store) ? store : NO_STORE;
}

// Listed roughly in the order you'd walk through a store.
export const SECTIONS = [
  "Produce",
  "Bakery",
  "Meat & Seafood",
  "Deli",
  "Dairy & Eggs",
  "Frozen",
  "Pantry",
  "Breakfast",
  "Snacks",
  "Beverages",
  "Household",
  "Personal Care",
  "Pet",
  "Other",
] as const;
export type Section = (typeof SECTIONS)[number];

export function isSection(value: string): value is Section {
  return (SECTIONS as readonly string[]).includes(value);
}

// "  Eggs " and "eggs" count as the same item.
export function toNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

const KEYWORDS: Record<Exclude<Section, "Other">, string[]> = {
  Produce: ["apple", "banana", "orange", "lemon", "lime", "grape", "berries", "strawberries", "blueberries", "raspberries", "blackberries", "avocado", "tomato", "potato", "sweet potato", "onion", "garlic", "ginger", "carrot", "celery", "cucumber", "lettuce", "romaine", "spinach", "kale", "arugula", "broccoli", "cauliflower", "zucchini", "squash", "bell pepper", "jalapeno", "mushroom", "cilantro", "parsley", "basil", "mint", "scallion", "green onion", "shallot", "cabbage", "corn", "pea", "snap pea", "green bean", "asparagus", "eggplant", "peach", "pear", "plum", "mango", "pineapple", "melon", "watermelon", "cantaloupe", "kiwi", "cherries", "salad", "herb", "fruit", "vegetable"],
  Bakery: ["bread", "bagel", "baguette", "bun", "hamburger bun", "hot dog bun", "tortilla", "croissant", "muffin", "english muffin", "pita", "naan", "sourdough", "cake", "donut"],
  "Meat & Seafood": ["chicken", "chicken breast", "chicken thigh", "beef", "ground beef", "steak", "turkey", "ground turkey", "pork", "pork chop", "bacon", "sausage", "ham", "lamb", "salmon", "shrimp", "fish", "cod", "tilapia", "meatball", "hot dog"],
  Deli: ["deli", "salami", "prosciutto", "pepperoni", "hummus", "rotisserie chicken", "sliced turkey", "lunch meat"],
  "Dairy & Eggs": ["milk", "egg", "cheese", "butter", "yogurt", "cream", "sour cream", "cream cheese", "half and half", "cottage cheese", "oat milk", "almond milk", "mozzarella", "parmesan", "cheddar", "feta", "ghee", "creamer"],
  Frozen: ["ice cream", "popsicle", "gelato", "sorbet", "frozen pizza"],
  Pantry: ["pasta", "spaghetti", "penne", "noodle", "rice", "flour", "sugar", "brown sugar", "oil", "olive oil", "vinegar", "salt", "black pepper", "spice", "cumin", "paprika", "cinnamon", "oregano", "garlic powder", "onion powder", "sauce", "crushed tomato", "tomato sauce", "pasta sauce", "marinara", "salsa", "soy sauce", "hot sauce", "ketchup", "mustard", "mayo", "mayonnaise", "dressing", "peanut butter", "almond butter", "jam", "jelly", "honey", "bean", "black bean", "chickpea", "lentil", "broth", "chicken broth", "chicken stock", "stock", "canned", "soup", "baking soda", "baking powder", "vanilla", "yeast", "coconut milk", "quinoa", "tuna", "olive"],
  Breakfast: ["cereal", "oatmeal", "oat", "granola", "pancake mix", "waffle", "maple syrup", "syrup"],
  Snacks: ["chip", "tortilla chip", "cracker", "pretzel", "popcorn", "cookie", "nut", "almond", "cashew", "walnut", "trail mix", "granola bar", "candy", "chocolate", "fruit snack", "goldfish"],
  Beverages: ["water", "sparkling water", "soda", "juice", "orange juice", "apple juice", "coffee", "tea", "kombucha", "wine", "beer", "seltzer", "lemonade", "la croix"],
  Household: ["paper towel", "toilet paper", "trash bag", "garbage bag", "dish soap", "dishwasher", "detergent", "laundry", "sponge", "foil", "aluminum foil", "plastic wrap", "ziploc", "napkin", "battery", "batteries", "cleaner", "light bulb", "paper plate"],
  "Personal Care": ["shampoo", "conditioner", "toothpaste", "toothbrush", "deodorant", "soap", "body wash", "lotion", "sunscreen", "floss", "razor", "tissue", "cotton ball"],
  Pet: ["dog food", "cat food", "cat litter", "litter", "dog treat", "pet food"],
};

// Longest keywords are checked first, so "peanut butter" beats "butter"
// and "orange juice" beats "orange".
const KEYWORD_LIST = Object.entries(KEYWORDS)
  .flatMap(([section, words]) =>
    words.map((word) => ({
      section: section as Section,
      pattern: new RegExp(`\\b${word}(s|es)?\\b`),
      length: word.length,
    }))
  )
  .sort((a, b) => b.length - a.length);

export function guessSection(name: string): Section {
  const key = toNameKey(name);
  if (/\bfrozen\b/.test(key)) return "Frozen";
  const match = KEYWORD_LIST.find((k) => k.pattern.test(key));
  return match ? match.section : "Other";
}

// Adding "eggs 2" when "eggs 1" is already listed gives "3".
// Anything that isn't a plain number gets joined: "1 lb + 2 lb".
export function combineQuantities(a: string | null, b: string | null): string | null {
  const first = a?.trim() || "";
  const second = b?.trim() || "";
  if (!first) return second || null;
  if (!second) return first;
  if (/^\d+(\.\d+)?$/.test(first) && /^\d+(\.\d+)?$/.test(second)) {
    return String(Number(first) + Number(second));
  }
  return `${first} + ${second}`;
}

// Words that describe how an ingredient is prepped or what size it is, rather
// than what to buy. Stripped so "2 large eggs, beaten" goes on the list as "Eggs".
const PREP_WORDS = [
  "fresh", "freshly", "chopped", "diced", "minced", "sliced", "grated", "shredded",
  "crushed", "peeled", "cubed", "halved", "quartered", "trimmed", "rinsed", "drained",
  "softened", "melted", "beaten", "cooked", "packed", "sifted", "toasted",
  "squeezed", "warmed", "steamed", "very", "finely", "roughly", "coarsely", "thinly", "thickly", "lightly",
  "large", "medium", "small", "extra-large", "jumbo",
  "all-purpose", "extra-virgin", "extra virgin", "unsalted", "salted",
  "boneless", "skinless", "room temperature", "cold", "warm", "divided", "optional",
];
const PREP_PATTERN = new RegExp(
  `\\b(${PREP_WORDS.map((w) => w.replace(/[-\s]/g, "[-\\s]")).join("|")})\\b`,
  "g"
);
// Amounts written as words, e.g. "a pinch of salt" or "1 (14 oz) can tomatoes".
const LEADING_AMOUNT = new RegExp(
  "^(?:(?:a|an|each|some|few|handfuls?|pinch(?:es)?|dash(?:es)?|splash|cans?|jars?|packages?|pkg|bags?|box|boxes|bottles?|" +
    "bunch(?:es)?|heads?|cloves?|sticks?|stalks?|ribs?|sprigs?|pods?|pieces?|c|cups?|tbsps?|tablespoons?|tsps?|teaspoons?|" +
    "oz|ounces?|lbs?|pounds?|g|gm|grams?|kg|ml|l|liters?|litres?|quarts?|pints?|gallons?)\\.?(?:\\s+|$))+(?:of\\s+)?"
);
// Left over when a recipe offers two versions ("full-fat or low-fat yogurt"): not a product by itself.
const NOT_A_PRODUCT = /^(full-fat|low-fat|reduced-fat|nonfat|store-bought|homemade|freshly ground|ground|dry|ripe|light|dark)$/;
// "corn or flour tortillas" is corn tortillas, not corn; "vegetable or canola oil" is vegetable oil.
const SHARED_NOUN =
  /\b(corn|flour|vegetable|canola|avocado|olive|peanut|grapeseed|coconut|sunflower|chicken|beef|rainbow|red|white|green|black|brown|dark|light|oat|almond)\s+or\s+(?:[\w-]+\s+){1,2}(oil|tortillas?|broth|stock|chard|vinegar|milk|beans?|rice|wine|sugar|lentils?|onions?)\b/;

// Things sold in a container, where the full product name and size matter:
// "1 (14 oz) can diced tomatoes" → "Can of diced tomatoes (14 oz)".
const CONTAINERS: Record<string, string> = {
  can: "can", cans: "can", tin: "tin", tins: "tin", jar: "jar", jars: "jar",
  package: "package", packages: "package", pkg: "package", bag: "bag", bags: "bag",
  box: "box", boxes: "box", bottle: "bottle", bottles: "bottle", carton: "carton",
  cartons: "carton", container: "container", containers: "container", tub: "tub", tubs: "tub",
};
const CONTAINER_PATTERN = new RegExp(
  "^(?:(?:[\\d/.½¼¾⅓⅔⅛-]+|an?|one|two)\\s+)*" + // how many: "1", "1 1/2", "a", "one"
    "(?:\\(([^)]*)\\)\\s*|(\\d+(?:\\.\\d+)?[-\\s]?(?:oz|ounces?|fl\\.? oz|ml|g|grams?|lbs?|pounds?|l|liters?))\\s+)?" + // size
    `(${Object.keys(CONTAINERS).join("|")})\\b\\s*(?:of\\s+)?(.+)$`
);

function containerName(text: string): string | null {
  const match = text.match(CONTAINER_PATTERN);
  if (!match) return null;
  const [, parenSize, plainSize, container, afterContainer] = match;
  // The size can also come after the container: "box (16 oz) penne pasta".
  const late = afterContainer.match(/^\(([^)]*)\)\s*(.*)$/);
  const rest = late ? late[2] : afterContainer;
  const product = rest
    .split(/,|;|\bor\b|\bfor\b/)[0] // ", drained" is prep, not part of the product
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!product) return null;
  const size = (parenSize ?? plainSize ?? late?.[1] ?? "")
    .replace(/^about\s+/, "")
    .replace(/(\d)-(?=[a-z])/, "$1 ") // "14-ounce" → "14 ounce"
    .trim();
  const name = `${CONTAINERS[container]} of ${product}${size ? ` (${size})` : ""}`;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function cleanPart(part: string): string {
  let name = part.replace(/^[\d\s/.½¼¾⅓⅔⅛-]+/, " ").trim();
  name = name.replace(/^to\s+[\d\s/.½¼¾⅓⅔⅛-]+/, ""); // the rest of "1 to 1 1/2 pounds"
  name = name.replace(LEADING_AMOUNT, "");
  name = name.replace(/^(juice|zest) of\s+(\d+\s+|an?\s+)?/, ""); // "juice of 1 lemon" → "lemon"
  // Crushed tomatoes come in a can; "crushed" isn't something you do to fresh ones.
  if (!/^crushed tomato(es)?$/.test(name.trim())) name = name.replace(PREP_PATTERN, " ").trim();
  name = name.replace(LEADING_AMOUNT, ""); // again, for "large cloves garlic"
  name = name.replace(/^garlic cloves?$/, "garlic");
  name = name.replace(/[^\p{L}\p{N}'&\s-]/gu, " ").replace(/\s+/g, " ").replace(/^[\s-]+|[\s-]+$/g, "");
  return NOT_A_PRODUCT.test(name) ? "" : name;
}

// Turns a recipe ingredient into a plain grocery item name:
// "all-purpose flour, sifted" → "Flour", "a pinch of salt" → "Salt".
export function genericIngredientName(ingredient: string): string {
  const lower = ingredient
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^([a-z]+ )?\/ ?[\d\s/.]+ ?[a-z]+ /, "$1"); // "cups / 400g lentils" gives the amount twice
  const container = containerName(lower);
  if (container) return container;

  // Use the first part that names a food: "salted, roasted peanuts" skips "salted".
  const parts = lower
    .replace(/\([^)]*\)/g, " ") // "(14 oz)", "(about 2 cups)"
    .replace(SHARED_NOUN, "$1 $2")
    .split(/,|;|\bor\b|\bfor\b|\bto taste\b|\bat the table\b|\bplus\b/); // "…, chopped", "… or water"
  const name = parts.map(cleanPart).find(Boolean) ?? "";

  const fallback = ingredient.split(",")[0].trim();
  const result = name || fallback;
  return result.charAt(0).toUpperCase() + result.slice(1);
}

// Splits what someone said to Siri ("add milk, bread and 2 lbs chicken")
// into separate items: Milk; Bread; Chicken (2 lbs).
const NUMBER_WORDS: Record<string, string> = {
  a: "1", an: "1", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6",
  seven: "7", eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12",
};
const QUICK_UNITS =
  "lbs?|pounds?|oz|ounces?|gallons?|half gallons?|bags?|boxes|box|cans?|bottles?|packs?|packages?|cartons?|jars?|bunch(?:es)?|dozen|loaf|loaves";
// Number and unit must each be followed by a space, so "apples" isn't "a pples"
// and "canola oil" isn't "can ola oil".
const QUICK_QUANTITY = new RegExp(
  `^(?:(\\d+(?:\\.\\d+)?|${Object.keys(NUMBER_WORDS).join("|")})\\s+)?(?:(${QUICK_UNITS})\\s+)?(?:of\\s+)?(.+)$`,
  "i"
);

export function splitQuickAdd(text: string): { name: string; quantity: string | null }[] {
  const cleaned = text
    .trim()
    .replace(/^(please\s+)?add\s+/i, "")
    .replace(/\s+to\s+(the\s+)?(grocery\s+|shopping\s+)?(list|groceries)\.?$/i, "");

  return cleaned
    .split(/\n|,|;|\band\b|&/i)
    .map((part) => part.trim().replace(/[.!?]+$/, "").replace(/^(some|more)\s+/i, ""))
    .filter(Boolean)
    .map((part) => {
      const match = part.match(QUICK_QUANTITY);
      const rawCount = match?.[1]?.toLowerCase();
      const count = rawCount ? NUMBER_WORDS[rawCount] ?? rawCount : null;
      const unit = match?.[2]?.toLowerCase() ?? null;
      let name = (match?.[3] ?? part).trim();
      // "a bread" → just "Bread"; "2 avocados" keeps its 2.
      const quantity = unit ? [count, unit].filter(Boolean).join(" ") : count && count !== "1" ? count : null;
      if (!name) name = part;
      return { name: name.charAt(0).toUpperCase() + name.slice(1), quantity };
    });
}

// One thing typed into the grocery list's add box: "2 lemons", "1.5 lb salmon", "eggs x2".
// Only a number followed by a space counts as an amount, so "2% milk" and "box cutters" stay whole,
// and nothing is split: "mac and cheese" is one item.
const TYPED_AMOUNT = new RegExp(`^(\\d+\\s\\d/\\d|\\d+(?:[./]\\d+)?)\\s+(?:(${QUICK_UNITS}|kg|g|ml|l)\\s+)?(?:of\\s+)?(\\S.*)$`, "i");

export function readTypedItem(text: string): { name: string; quantity: string | null } {
  const capital = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
  const typed = text.trim().replace(/\s+/g, " ");
  const after = typed.match(/^(.*\S)\s+[x×]\s?(\d+)$/i);
  if (after) return { name: capital(after[1]), quantity: after[2] };
  const before = typed.match(TYPED_AMOUNT);
  if (before) return { name: capital(before[3]), quantity: [before[1], before[2]?.toLowerCase()].filter(Boolean).join(" ") };
  return { name: capital(typed), quantity: null };
}
