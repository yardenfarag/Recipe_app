import { kitchenInstruction, type KitchenProfile } from '../kitchenProfile';
import { isPetTreat } from '../petTreats';
import { recipeIsInvented } from '../recipeOrigin';
import { resolveRecipeSourceLanguage } from '../recipeSourceLanguage';
import type { ExtractedRecipe } from '../../types/recipe';
import { fetchCloudKitchenProfile } from './kitchen';
import { transformRecipe } from './transformRecipe';

/**
 * "Adapt new recipes automatically" (Settings → kitchen) on a Snap or an import: rewrites the recipe for the person's
 * allergies, diets, swaps and dislikes, keeping the original so it can be reverted. Guessed recipes, recipes
 * without ingredients and treats for a pet stay as they are. Does not use a remix. A recipe saved from the Hub is adapted after it is
 * saved, and only when it doesn't fit (hubFit.ts).
 *
 * `translateTo`: the app language, for a batch import that saves without opening (PIN-218). The server then also
 * translates the adapted text for the saved copy.
 *
 * `failed` is true when the preference is on but the rewrite didn't work; the Snap is still ready, as it came.
 */
export async function applyKitchenOnExtract(
  userId: string,
  recipe: ExtractedRecipe,
  options: { translateTo?: string } = {},
): Promise<{ recipe: ExtractedRecipe; failed: boolean }> {
  if (recipe.ingredients.length === 0 || recipeIsInvented(recipe) || isPetTreat(recipe)) return { recipe, failed: false };
  try {
    const { recipe: adapted, failed } = await adaptToKitchen(await fetchCloudKitchenProfile(userId), recipe, options);
    return { recipe: adapted, failed };
  } catch (error) {
    console.warn('[kitchen] auto-apply skipped', error);
    return { recipe, failed: true };
  }
}

/**
 * The recipe rewritten for this kitchen, not saved yet. It comes back as it was when the preference is off, when the
 * cook told Pinch nothing to adapt it to, and when the rewrite failed (`code` is the server's reason, such as
 * "daily_limit").
 */
export async function adaptToKitchen(
  kitchen: KitchenProfile,
  recipe: ExtractedRecipe,
  { translateTo }: { translateTo?: string } = {},
): Promise<{ recipe: ExtractedRecipe; failed: boolean; code?: string }> {
  const instruction = kitchen.autoApplyOnExtract ? kitchenInstruction(kitchen) : null;
  if (!instruction) return { recipe, failed: false };
  const adapted = await transformRecipe(
    kitchen.diets[0] ?? 'custom',
    {
      title: recipe.title,
      servings: recipe.servings,
      ingredients: recipe.ingredients,
      instructions: recipe.instructions,
      calories: recipe.calories,
      original_url: recipe.original_url,
      source_language: recipe.source_language,
    },
    instruction,
    { kitchenAutoApply: true, translateTo },
  );
  if (adapted.status !== 'ok' || !adapted.recipe) return { recipe, failed: true, code: adapted.code };
  return {
    failed: false,
    recipe: {
      ...recipe,
      servings: adapted.recipe.servings,
      ingredients: adapted.recipe.ingredients,
      instructions: adapted.recipe.instructions,
      calories: adapted.recipe.calories,
      nutrition: adapted.recipe.nutrition ?? null,
      // ADR 017: present only when the adaptation changed the steps.
      ...(adapted.recipe.appliances !== undefined ? { appliances: adapted.recipe.appliances } : {}),
      // The notes were about the recipe before this (PIN-231).
      check_notes: null,
      kitchen_adapted_summary: adapted.recipe.summary,
      kitchen_original: {
        title: recipe.title,
        servings: recipe.servings,
        ingredients: recipe.ingredients,
        instructions: recipe.instructions,
        calories: recipe.calories,
        nutrition: recipe.nutrition ?? null,
        appliances: recipe.appliances,
        // PIN-188: Revert saves the text back in this language, even after a swap on a translation changed the recipe's.
        language: resolveRecipeSourceLanguage(recipe),
      },
    },
  };
}
