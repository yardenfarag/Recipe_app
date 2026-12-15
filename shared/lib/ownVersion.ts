import type { Recipe } from '../types/recipe';

/**
 * "Your version": the recipe was adapted, remixed or edited since it was saved. The database keeps the mark (trigger
 * `recipes_mark_own_version`); the apps apply the same rule so the Library shows it before the save comes back, and for
 * guests.
 */

type Content = Pick<Recipe, 'ingredients' | 'instructions'>;

/**
 * What a cook reads. Grams and spoons are worked out in the background, so they don't count. Nor do headings and the
 * order of the rows: the server puts old recipes under headings on its own.
 */
function words({ ingredients, instructions }: Content): string {
  return JSON.stringify([
    ingredients.map(({ name, quantity, unit }) => JSON.stringify([name.trim(), quantity, (unit ?? '').trim()])).sort(),
    instructions.map(({ text }) => text.trim()),
  ]);
}

/** Whether two versions read the same. */
export function sameWords(a: Content, b: Content): boolean {
  return words(a) === words(b);
}

export function ownVersionAfter(before: Recipe, after: Recipe): boolean {
  if (after.extraction_source === 'manual') return false;
  if (after.kitchen_adapted_summary) return true;
  if (before.kitchen_original && !after.kitchen_original && sameWords(after, before.kitchen_original)) return false;
  if (before.extraction_status === 'partial') return before.own_version === true;
  return before.own_version === true || !sameWords(before, after);
}

/**
 * Whether the cook has left the recipe's content alone since `before` was read: nothing edited, swapped, remixed or
 * adapted. What the server works out in the background (labels, grams, estimates) doesn't count.
 */
export function untouchedSince(before: Recipe, now: Recipe): boolean {
  return (
    !isOwnVersion(now) &&
    !now.kitchen_original &&
    now.servings === before.servings &&
    now.extraction_source === before.extraction_source &&
    // Calories set by hand (ADR 018): adapting would write its own over them.
    !now.locked_fields?.includes('calories') &&
    sameWords(before, now)
  );
}

/** The Library card's mark. */
export function isOwnVersion(recipe: Pick<Recipe, 'own_version' | 'kitchen_adapted_summary' | 'extraction_source'>): boolean {
  return recipe.extraction_source !== 'manual' && (recipe.own_version === true || Boolean(recipe.kitchen_adapted_summary));
}
