import { z } from "zod";
import type { ParsedIngredient } from "@/lib/ingredient-parser";
import type { SwapSuggestions } from "@/lib/recipe-swaps";

export class SubstitutionError extends Error {}

const MODEL = "claude-sonnet-5";
const MAX_ON_HAND = 120;

const SYSTEM_PROMPT = `You help a home cook who is about to make a recipe and has just found they are out of one ingredient. Suggest what they can use instead, for this recipe specifically.

REPLACEMENTS
- Give up to 3 replacements, best first. Each must do the same job the missing ingredient does in THIS recipe (fat, acid, leavening, thickener, flavor, texture, liquid), judged from the ingredient list and the steps. Do not give generic swaps that would fail here.
- Only suggest ordinary things a home kitchen is likely to have. Prefer anything on the "in the house" list when it would work well, and set on_hand to true only when every part of that replacement is on that list or is already another ingredient of this recipe.
- Never suggest something the cook says they are also out of, and respect the household's dislikes and diet notes.
- If nothing would give a good result, return fewer replacements, or none. A short honest list beats a bad swap. Never suggest a replacement that makes the dish unsafe (for example, do not replace a curing or canning ingredient).

AMOUNTS
- Write each replacement as 1 to 3 parts, each with quantity, unit and item, sized for the recipe exactly as written (the app scales amounts itself).
- Convert the amount properly for the replacement (for example 1 cup buttermilk becomes 1 cup milk plus 1 tablespoon lemon juice; 1 tablespoon fresh herbs becomes 1 teaspoon dried).
- quantity is digits only, as a whole number, decimal, fraction or mixed number: "2", "0.5", "1/2", "1 1/2". Use null when the recipe gives no amount ("to taste"). unit uses the same style of units as the recipe, or null. item is the plain ingredient name with any needed prep ("lemon juice", "dried oregano", "plain Greek yogurt, thinned with water").

HOW
- For each replacement, one plain sentence of at most 25 words: what to do differently in the steps if anything (timing, heat, when to add it), and how the dish will turn out compared with the original.

LEAVING IT OUT
- can_leave_out is true only when the dish still works without the ingredient (a garnish, an optional flavoring, one of several similar seasonings). Then leave_out_note says in one short sentence what will be different. Otherwise can_leave_out is false and leave_out_note is null.

STEPS
- steps lists the numbers of the steps that use the missing ingredient, so the app can remind the cook there. Include steps that use it without naming it (for example "add the dry ingredients" when it is one of them).`;

const TOOL = {
  name: "suggest_replacements",
  description: "Record what the cook can use instead of the missing ingredient.",
  // Strict mode makes the reply follow this shape exactly. Without it the model
  // sometimes sent the replacements list as one long piece of text, which failed to read.
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      replacements: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            parts: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                properties: {
                  quantity: { type: ["string", "null"] },
                  unit: { type: ["string", "null"] },
                  item: { type: "string" },
                },
                required: ["quantity", "unit", "item"],
              },
            },
            how: { type: "string" },
            on_hand: { type: "boolean" },
          },
          required: ["parts", "how", "on_hand"],
        },
      },
      can_leave_out: { type: "boolean" },
      leave_out_note: { type: ["string", "null"] },
      steps: { type: "array", items: { type: "integer" } },
    },
    required: ["replacements", "can_leave_out", "leave_out_note", "steps"],
  },
};

const outputSchema = z.object({
  replacements: z
    .array(
      z.object({
        parts: z.array(z.object({ quantity: z.string().nullable().optional(), unit: z.string().nullable().optional(), item: z.string() })),
        how: z.string(),
        on_hand: z.boolean().optional(),
      })
    )
    .default([]),
  can_leave_out: z.boolean().optional(),
  leave_out_note: z.string().nullable().optional(),
  steps: z.array(z.number()).default([]),
});

const line = (ing: ParsedIngredient) => [ing.quantity, ing.unit, ing.item].filter(Boolean).join(" ") || ing.raw;

export async function suggestSubstitutions(input: {
  title: string;
  ingredients: ParsedIngredient[];
  instructions: string[];
  /** Which ingredient the cook is out of. */
  index: number;
  /** Other things the cook has already said they're out of tonight. */
  alsoOut: string[];
  /** What the family has listed as being in the house. */
  onHand: string[];
  dislikes: string | null;
  dietGoals: string | null;
}): Promise<SwapSuggestions> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new SubstitutionError("Swap ideas aren't set up yet (the Anthropic key is missing).");

  const missing = input.ingredients[input.index];
  const sections = [
    `Recipe: ${input.title}`,
    `Ingredients:\n${input.ingredients.map((ing) => `- ${line(ing)}`).join("\n")}`,
    `Steps:\n${input.instructions.map((step, i) => `${i + 1}. ${step}`).join("\n") || "(none written)"}`,
    `The cook is out of: ${line(missing)}`,
    input.alsoOut.length > 0 && `They are also out of (do not suggest these): ${input.alsoOut.join("; ")}`,
    input.onHand.length > 0 && `In the house:\n${input.onHand.slice(0, MAX_ON_HAND).map((name) => `- ${name}`).join("\n")}`,
    input.dislikes && `Household dislikes and spice level: ${input.dislikes}`,
    input.dietGoals && `Household diet notes: ${input.dietGoals}`,
  ].filter(Boolean);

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
        max_tokens: 1500,
        system: SYSTEM_PROMPT,
        tools: [TOOL],
        tool_choice: { type: "tool", name: TOOL.name },
        messages: [{ role: "user", content: sections.join("\n\n") }],
      }),
      signal: AbortSignal.timeout(40000),
    });
  } catch {
    throw new SubstitutionError("Couldn't reach the swap service. Check your connection and try again.");
  }
  if (!res.ok) {
    const detail = (await res.json().catch(() => null))?.error?.message;
    console.error("substitution error", res.status, detail);
    throw new SubstitutionError(`The swap service returned an error (HTTP ${res.status}). Try again.`);
  }

  const json = await res.json();
  const block = (json?.content ?? []).find((b: { type: string }) => b.type === "tool_use");
  const parsed = outputSchema.safeParse(block?.input);
  if (!parsed.success) {
    console.error("substitution parse error", json?.stop_reason, JSON.stringify(block?.input ?? json?.content).slice(0, 1500));
    throw new SubstitutionError("Didn't get usable swap ideas back. Try again.");
  }

  const clean = (text: string | null | undefined, max: number) => text?.trim().replace(/\s+/g, " ").slice(0, max) || null;
  const options = parsed.data.replacements
    .map((r) => ({
      parts: r.parts
        .map((p) => ({ quantity: clean(p.quantity, 20), unit: clean(p.unit, 30), item: clean(p.item, 120) ?? "" }))
        .filter((p) => p.item)
        .slice(0, 3),
      how: clean(r.how, 240) ?? "",
      onHand: r.on_hand ?? false,
    }))
    .filter((o) => o.parts.length > 0)
    .slice(0, 3);
  const leaveOutNote = parsed.data.can_leave_out ? clean(parsed.data.leave_out_note, 200) ?? "The dish still works without it." : null;
  // The model counts steps from 1; the app counts from 0.
  const steps = Array.from(new Set(parsed.data.steps.map((n) => Math.round(n) - 1))).filter((n) => n >= 0 && n < input.instructions.length);

  return { options, leaveOutNote, steps };
}
