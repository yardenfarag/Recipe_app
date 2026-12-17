import { isPetTreat } from './petTreats';
import type { Recipe } from '../types/recipe';

/**
 * The serving count a recipe opens at: the cook's usual one ("Default servings"), so every recipe is already
 * scaled for the people at their table. Display only, like the stepper: the saved recipe keeps its own count.
 *
 * Things made by the batch keep their own count. Half a tray of 24 cookies, or a cake for 2 in a pan for 8, is not
 * what "I usually cook for 2" means. Nor is a batch of dog biscuits.
 */

/** A recipe that makes this many or more is a batch (cookies, rolls, meatballs to freeze). */
export const BATCH_SERVINGS = 12;

/** Tags that mean it is baked or set as a whole. Tags are stored in English. */
const BATCH_TAGS = new Set(['dessert', 'desserts', 'baking', 'baked goods', 'bread', 'breads', 'cake', 'cakes', 'cookies', 'pastry']);

type Scalable = Pick<Recipe, 'servings'> & Partial<Pick<Recipe, 'courses' | 'tags' | 'treat_for'>>;

export function isMadeByTheBatch(recipe: Scalable): boolean {
  return (
    recipe.servings >= BATCH_SERVINGS ||
    Boolean(recipe.courses?.includes('dessert')) ||
    isPetTreat(recipe) ||
    Boolean(recipe.tags?.some((tag) => BATCH_TAGS.has(tag.trim().toLowerCase())))
  );
}

export function startingServings(recipe: Scalable, defaultServings: number | null | undefined): number {
  const own = Math.max(1, recipe.servings);
  if (!defaultServings || defaultServings < 1 || isMadeByTheBatch(recipe)) return own;
  return defaultServings;
}
