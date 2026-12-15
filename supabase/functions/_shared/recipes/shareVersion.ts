/**
 * What a shared recipe says about the cook who changed it: that it is their own version, which ingredients they
 * swapped, and their first name if they turned that on (PIN-238, ADR 042).
 *
 * Anyone with the link reads this, so it is built here from the stored recipe and holds nothing else: no reason for a
 * swap, no diet or allergy, no summary, no note. The only words taken from the request are the name, and it is cleaned.
 * It stays out of `snapshotFromRecipe` and `publicSnapshot`, which event menus use too, and out of a friend's copy.
 */
import { type IngredientSwap, pairIngredients } from './ingredientSwaps.ts';
import { resolveRecipeSourceLanguage } from './recipeSourceLanguage.ts';
import { cleanShareName } from './shareName.ts';

const MAX_SWAPS = 20;
const MAX_FOOD_CHARS = 100;

/** What the sender chose on the share step: list the swaps or not, and the name to add, if any. */
export interface ShareChoice {
  swaps: boolean;
  name: string | null;
}

/** `version` in a share's snapshot. Absent: the recipe wasn't changed, or the link is from before this. */
export interface StoredVersion {
  /** The swaps the page lists. Empty when the sender hid them, or when they can't be listed. */
  swaps: IngredientSwap[];
  name?: string;
  /** Whether the sender wants the swaps listed. Absent: they were never asked (an older app). */
  listed?: boolean;
}

/** What anyone with the link gets. */
export interface PublicVersion {
  swaps: IngredientSwap[];
  name?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** One line of plain text: no control characters, none that turn the text around them. */
function foodText(value: unknown): string {
  if (typeof value !== 'string') return '';
  const line = value.replace(/\p{C}+/gu, ' ').replace(/\s+/g, ' ').trim();
  return [...line].slice(0, MAX_FOOD_CHARS).join('').trim();
}

const rowsOf = (value: unknown) => (Array.isArray(value) ? value.filter(isRecord) : []);

/** The app's rule for "Your version" (shared/lib/ownVersion.ts, isOwnVersion). */
export function isOwnVersion(recipe: Record<string, unknown>): boolean {
  return recipe.extraction_source !== 'manual' && (recipe.own_version === true || Boolean(recipe.kitchen_adapted_summary));
}

/**
 * The swaps since the kept original. Empty when there is none (the cook edited or remixed it), when it is in another
 * language than the recipe is now, or when no ingredient changed.
 */
export function recipeSwaps(recipe: Record<string, unknown>): IngredientSwap[] {
  const original = recipe.kitchen_original;
  if (!isOwnVersion(recipe) || !isRecord(original)) return [];

  const text = (from: Record<string, unknown>) => ({
    title: typeof from.title === 'string' ? from.title : '',
    ingredients: rowsOf(from.ingredients),
    instructions: rowsOf(from.instructions),
    source_language: typeof recipe.source_language === 'string' ? recipe.source_language : null,
  });
  const before = typeof original.language === 'string' ? original.language : resolveRecipeSourceLanguage(text(original));
  if (before !== resolveRecipeSourceLanguage(text(recipe))) return [];

  const names = (rows: Record<string, unknown>[]) =>
    rows
      .map((row) => ({ name: foodText(row.name), part: typeof row.part === 'string' ? row.part : null }))
      .filter((row) => row.name);
  return pairIngredients(names(rowsOf(original.ingredients)), names(rowsOf(recipe.ingredients))).slice(0, MAX_SWAPS);
}

/** `version` in a `create` request. Null: not sent, so the app is from before the share step. */
export function readShareChoice(value: unknown): ShareChoice | null {
  if (!isRecord(value)) return null;
  return { swaps: value.swaps === true, name: cleanShareName(value.name) };
}

/** What the sender chose for a live link, from its snapshot. Null: they were never asked. */
export function storedChoice(snapshot: unknown): ShareChoice | null {
  const version = isRecord(snapshot) ? snapshot.version : null;
  if (!isRecord(version) || typeof version.listed !== 'boolean') return null;
  return { swaps: version.listed, name: cleanShareName(version.name) };
}

/**
 * `version` for the snapshot, or null when the recipe is as it was saved. Without a choice it only says that the recipe
 * was changed: an older app couldn't show its cook the list first.
 */
export function shareVersion(recipe: Record<string, unknown>, choice: ShareChoice | null): StoredVersion | null {
  if (!isOwnVersion(recipe)) return null;
  if (!choice) return { swaps: [] };
  return {
    swaps: choice.swaps ? recipeSwaps(recipe) : [],
    ...(choice.name ? { name: choice.name } : {}),
    listed: choice.swaps,
  };
}

/** What a viewer of the link gets. Snapshots are stored JSON, so every word is cleaned again on the way out. */
export function publicVersion(snapshot: unknown): PublicVersion | undefined {
  const version = isRecord(snapshot) ? snapshot.version : null;
  if (!isRecord(version)) return undefined;
  const swaps = version.listed === true ? rowsOf(version.swaps) : [];
  const name = cleanShareName(version.name);
  return {
    swaps: swaps
      .map((swap) => ({ from: foodText(swap.from), to: foodText(swap.to) || null }))
      .filter((swap) => swap.from)
      .slice(0, MAX_SWAPS),
    ...(name ? { name } : {}),
  };
}
