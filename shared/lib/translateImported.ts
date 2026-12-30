import { localizeIngredientUnits } from './culinaryUnits';
import { ensureRecipeTranslation } from './ensureRecipeTranslation';
import { isRecipeLanguageCode } from './recipeLanguages';
import { resolveRecipeSourceLanguage } from './recipeSourceLanguage';
import type { ImportTranslation } from './supabase/extractRecipe';
import { fetchRecipeTranslation, upsertRecipeTranslation } from './supabase/recipeTranslations';
import type { ExtractedRecipe, RecipeTranslationContent } from '../types/recipe';

export type ImportedTranslation =
  /** Written in the app's language already, or the app is in a language Pinch doesn't translate into. */
  | { status: 'source' }
  | { status: 'ok'; language: string; content: RecipeTranslationContent }
  /** `save_failed`: translated, but it couldn't be stored with the saved recipe. */
  | { status: 'failed'; code?: string; message?: string };

/**
 * The last step of a Snap (PIN-252): the recipe that just came in, in the app's language, before it opens. The page it
 * opens on then has the translation already and no wait of its own, where the cook used to watch one wait finish and
 * another begin.
 *
 * `made` is what the import translated before it answered. Pass it only for the text exactly as the import gave it: a
 * recipe adapted to the cook's kitchen since has other words. Without it (an older server, an adapted recipe, a
 * recipe from the Hub) the stored translation is used, and only when there is none is one made here, after
 * `onTranslating` so the wait can say so.
 *
 * `recipeId` is the saved copy. Left out, the recipe isn't saved: nothing is looked up or stored, and the caller keeps
 * the content with its draft. A translation that failed in the import is not tried again: the cook has waited for it
 * once. Never throws.
 */
export async function translateImported(options: {
  recipe: ExtractedRecipe;
  language: string;
  recipeId?: string;
  made?: ImportTranslation | null;
  onTranslating?: (from: string, to: string) => void;
}): Promise<ImportedTranslation> {
  const { recipe, language, recipeId, onTranslating } = options;
  const source = resolveRecipeSourceLanguage(recipe);
  if (source === language || !isRecipeLanguageCode(language)) return { status: 'source' };
  const made = options.made?.language === language ? options.made : null;

  try {
    // The import kept its translation for the saved copy, and the Hub hands its own over: usually it is there already.
    const stored = recipeId ? await fetchRecipeTranslation(recipeId, language).catch(() => null) : null;
    if (stored) return { status: 'ok', language, content: stored };

    if (made?.status === 'failed') return { status: 'failed', code: made.code };

    let content: RecipeTranslationContent;
    if (made) {
      content = {
        title: made.recipe.title,
        ingredients: localizeIngredientUnits(made.recipe.ingredients, language),
        instructions: made.recipe.instructions,
        translation_version: made.translation_version ?? null,
      };
    } else {
      onTranslating?.(source, language);
      const result = await ensureRecipeTranslation({ recipe, targetLanguage: language });
      if (result.status === 'source') return { status: 'source' };
      if (result.status === 'failed') return { status: 'failed', code: result.code, message: result.message };
      content = result.content;
    }

    if (recipeId) {
      try {
        await upsertRecipeTranslation(recipeId, language, content);
      } catch {
        return { status: 'failed', code: 'save_failed' };
      }
    }
    return { status: 'ok', language, content };
  } catch {
    return { status: 'failed' };
  }
}
