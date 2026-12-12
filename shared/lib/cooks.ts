import type { TFunction } from 'i18next';

import type { Recipe } from '../types/recipe';
import { formatCookedDate } from './formatCookedDate';

/**
 * How many times a recipe was cooked (PIN-193). The database keeps the count from `last_cooked_at`; the apps apply
 * the same rule so the number on screen is right before the save comes back, and for guests.
 */

/** Marking it again within this long is the same cook: there is no undo for a second tap. Same as `is_new_cook`. */
export const SAME_COOK_MS = 60 * 60 * 1000;

type Cooked = Pick<Recipe, 'last_cooked_at' | 'cook_count'>;

/** The count to show. A recipe cooked before counts existed (a guest's, say) has a last time and no count: once. */
export function cookCountOf(recipe: Cooked): number {
  if (!recipe.last_cooked_at) return 0;
  return Math.max(1, recipe.cook_count ?? 0);
}

export function isNewCook(lastCookedAt: string | null | undefined, at: string): boolean {
  if (!lastCookedAt) return true;
  const before = Date.parse(lastCookedAt);
  return Number.isNaN(before) || Date.parse(at) - before >= SAME_COOK_MS;
}

/** The count once the recipe is marked cooked at `at`. */
export function cookCountAfter(recipe: Cooked, at: string): number {
  return cookCountOf(recipe) + (isNewCook(recipe.last_cooked_at, at) ? 1 : 0);
}

/** A Library tile's word on it: "Cooked Aug 12" after the first time, then "Cooked 4 times". Null if never cooked. */
export function cookedTileLabel(recipe: Cooked, t: TFunction, language: string): string | null {
  const count = cookCountOf(recipe);
  if (count > 1) return t('recipe.cookedTimes', { count });
  const date = recipe.last_cooked_at ? formatCookedDate(recipe.last_cooked_at, language) : '';
  return date ? t('recipe.cookedShort', { date }) : null;
}

/** The recipe page's line: "Cooked 4 times · Last time, Aug 12 — less salt". Empty if never cooked. */
export function cookedLine(recipe: Cooked & Pick<Recipe, 'cook_note'>, t: TFunction, language: string): string {
  const date = recipe.last_cooked_at ? formatCookedDate(recipe.last_cooked_at, language) : '';
  if (!date) return '';
  const note = recipe.cook_note?.trim();
  const last = note ? t('recipe.cookedOnWithNote', { date, note }) : t('recipe.cookedOn', { date });
  const count = cookCountOf(recipe);
  return count > 1 ? `${t('recipe.cookedTimes', { count })} · ${last}` : last;
}
