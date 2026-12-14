import { scaleIngredient } from "@shared/lib/ingredientAmounts";
import { mergeRewrittenInstructions, patchInstructionsForSubstitution } from "@shared/lib/patchInstructionsForSubstitution";
import type { RecipeLanguageCode } from "@shared/lib/recipeLanguages";
import {
  rewriteInstructionsForSubstitution,
  suggestSubstitution,
  type SubstitutionAlternative,
} from "@shared/lib/supabase/suggestSubstitution";
import type { Ingredient, Instruction } from "@shared/types/recipe";

export type SwapTarget = {
  index: number;
  /** At the servings on screen, as the reader sees it. */
  ingredient: Ingredient;
  servingsShown: number;
};

/** Why no alternatives came back: the server's code (`daily_limit`, `no_substitute`…) when it sent one. */
export type SwapFailure = { code: string | null; message: string | null };

/**
 * Two or three alternatives from `suggest-substitution` (ADR 005), or why there are none. Free, as on mobile, but
 * limited per day: the failure carries `daily_limit` so the dialog can say so instead of "try again".
 */
export async function findAlternatives(
  target: SwapTarget,
  context: { title: string; ingredients: Ingredient[]; language: RecipeLanguageCode | null },
): Promise<SubstitutionAlternative[] | SwapFailure> {
  const others = context.ingredients.filter((_, i) => i !== target.index).map((ingredient) => ingredient.name);
  try {
    const result = await suggestSubstitution(target.ingredient, context.title, others, context.language);
    if (result.status === "ok" && result.alternatives?.length) return result.alternatives;
    return { code: result.code ?? null, message: result.message ?? null };
  } catch {
    return { code: null, message: null };
  }
}

/**
 * The steps after a swap, as mobile makes them: the model rewrites the steps that use the ingredient; if that fails,
 * the old name is replaced by the new one in the steps, so the swap still goes through.
 *
 * Steps are stored at the recipe's own servings, and the swap was chosen at the servings on screen, so both amounts go
 * back to the recipe's own count before they reach the model. Otherwise a step would say 1 cup for a recipe that uses ½.
 */
export async function stepsAfterSwap(
  target: SwapTarget,
  alternative: SubstitutionAlternative,
  /** `servings`: the recipe's own count. */
  context: { title: string; instructions: Instruction[]; language: RecipeLanguageCode | null; servings: number },
): Promise<Instruction[]> {
  const patched = patchInstructionsForSubstitution(context.instructions, target.ingredient.name, alternative.name);
  const factor = Math.max(1, context.servings) / Math.max(1, target.servingsShown);
  try {
    const result = await rewriteInstructionsForSubstitution(scaleIngredient(target.ingredient, factor), scaleIngredient(alternative, factor), context.instructions, context.title, context.language);
    // A rewrite without exactly the recipe's steps isn't used (PIN-186).
    if (result.status === "ok" && result.instructions?.length) return mergeRewrittenInstructions(context.instructions, result.instructions) ?? patched;
  } catch {
    // The local patch stands.
  }
  return patched;
}
