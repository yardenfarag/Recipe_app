/**
 * The ingredient bank (PIN-205): how an ingredient is usually translated, learned from the Hub's translated recipes
 * (migration 20261212120000_ingredient_translation_bank.sql, rebuilt every night). The matches go to the translator as
 * hints beside the ingredient, so the same ingredient reads the same from recipe to recipe. The hand-written glossary
 * (translationGlossary.ts) still covers the terms a literal translation gets wrong.
 */
import { type Db, toJson } from '../core/supabaseAdmin.ts';
import { resolveRecipeSourceLanguage } from './recipeSourceLanguage.ts';
import type { TranslateRecipeInput } from './translateRecipe.ts';
import { isAppLanguage } from './translationTargets.ts';

/** A cook may be waiting, and the hints are optional: past this the recipe is translated without them. */
export const USUAL_NAMES_TIMEOUT_MS = 1_000;

/** The usual name of each ingredient the bank knows, by its index. Empty when there are none or the lookup fails. */
export async function usualIngredientNames(
  admin: Db,
  input: Pick<TranslateRecipeInput, 'targetLanguage' | 'title' | 'ingredients' | 'instructions'>,
): Promise<Map<number, string>> {
  const names = new Map<number, string>();
  if (!isAppLanguage(input.targetLanguage) || input.ingredients.length === 0) return names;
  try {
    const { data, error } = await admin
      .rpc('usual_ingredient_names', {
        p_source_language: resolveRecipeSourceLanguage(input),
        p_language: input.targetLanguage,
        p_ingredients: toJson(input.ingredients.map(({ name, quantity, unit }) => ({ name, quantity, unit }))),
      })
      .abortSignal(AbortSignal.timeout(USUAL_NAMES_TIMEOUT_MS));
    if (error) throw new Error(error.message);
    for (const row of data ?? []) names.set(row.line, row.usual_name);
  } catch (error) {
    console.warn('[ingredient-bank] translating without usual names', error instanceof Error ? error.message : error);
  }
  return names;
}
