import type { Recipe, RecipeCheckNote } from '../types/recipe';
import { fetchRecipeNotes } from './supabase/recipes';

/**
 * The notes on a recipe that looks wrong (PIN-231): "The recipe doesn't say how hot the oven should be." Pinch checks a
 * recipe while it is imported and stores what it found with the recipe (`check_notes`). A recipe without notes shows
 * nothing at all: never that it was checked.
 */

/** The notes in the app's language, or in the recipe's own where they have no translation. */
export function recipeNotesIn(recipe: Pick<Recipe, 'check_notes'>, language: string): string[] {
  const notes: unknown = recipe.check_notes;
  if (!Array.isArray(notes)) return [];
  return (notes as (Partial<RecipeCheckNote> | null)[])
    .map((note) => note?.translations?.[language] || note?.message)
    .filter((text): text is string => typeof text === 'string' && text.trim() !== '');
}

/** A check that isn't done when the import is takes a few seconds more. */
const LATE_MS = 6_000;
const JUST_SAVED_MS = 60_000;

/**
 * Notes found just after the recipe was saved, for a page that opened before they came: asks once, a few seconds later.
 * Returns what stops it, for an effect to clean up with.
 */
export function watchForLateNotes(
  recipe: Pick<Recipe, 'id' | 'check_notes' | 'created_at' | 'extraction_status'>,
  onNotes: (notes: RecipeCheckNote[]) => void,
  fetchNotes = fetchRecipeNotes,
): () => void {
  const age = recipe.created_at ? Date.now() - new Date(recipe.created_at).getTime() : Infinity;
  if (recipe.check_notes || recipe.extraction_status !== 'full' || !(age < JUST_SAVED_MS)) return () => undefined;
  let stopped = false;
  const timer = setTimeout(() => {
    fetchNotes(recipe.id).then(
      (notes) => {
        if (!stopped && notes?.length) onNotes(notes);
      },
      // Not worth a message: the notes are there the next time the recipe opens.
      () => undefined,
    );
  }, LATE_MS);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
