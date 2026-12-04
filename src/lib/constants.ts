export const CATEGORIES = [
  "Breakfast",
  "Lunch",
  "Dinner",
  "Dessert",
  "Snack",
  "Drink",
  "Side",
  "Sauce/Base",
] as const;

export const MEAL_TYPES = ["Breakfast", "Lunch", "Dinner", "Snack"] as const;

// sessionStorage key for an AI idea handed from "What can I make?" to the add-recipe page.
export const IDEA_DRAFT_KEY = "recipeIdeaDraft";

// The public demo account ("Demo Kitchen"). Anyone can open it from /demo without a password.
// Its content is a copy of a saved snapshot and is wiped back to that snapshot every night.
export const DEMO_HOUSEHOLD_ID = "demo-household";
export const DEMO_EMAIL = "demo@recipebox.example";
