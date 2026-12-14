import { isOwnVersion, sameWords } from "@shared/lib/ownVersion";
import { recipeContentEquals } from "@shared/lib/recipeContentEquals";
import { clearOwnVersion, updateRecipeContent } from "@shared/lib/supabase/recipes";
import type { Recipe } from "@shared/types/recipe";

import type { ContentChange } from "@/lib/recipe/actions/contentEdits";

/**
 * Saves a change to a recipe's own text and returns the saved row, with `textChanged` when the words changed (the
 * stored translations are gone then, ADR 012). Throws when the save fails; nothing on the page has changed by then.
 *
 * `opened`: the recipe as this page opened it. Back at those words (a remix undone) it is not "Your version" again,
 * which the database can't know by itself. Best effort: a mark left on is only a mark.
 */
export async function saveRecipeContent(recipe: Recipe, change: ContentChange, opened?: Recipe): Promise<{ saved: Recipe; textChanged: boolean }> {
  const { update, sourceLanguage } = change;
  // A translation on screen became the recipe's text: its language is saved in the same write as the words.
  const promoted = sourceLanguage != null && sourceLanguage !== recipe.source_language;
  let saved = await updateRecipeContent(recipe.id, promoted ? { ...update, source_language: sourceLanguage } : update);
  const asOpened = opened?.id === saved.id && !isOwnVersion(opened) && !saved.kitchen_adapted_summary && sameWords(opened, saved);
  if (saved.own_version === true && asOpened) {
    const cleared = await clearOwnVersion(saved.id).then(
      () => true,
      () => false,
    );
    if (cleared) saved = { ...saved, own_version: false };
  }
  return { saved, textChanged: promoted || !recipeContentEquals(recipe, update) };
}
