import { scoreCookTonight, type CookTonightFilters } from './cookTonight';
import { daysSince, lastScannedByPlace, PANTRY_STALE_DAYS, pantryHomeNames, pantryMatcher } from './pantry';
import type { PantryItem } from '../types/pantry';
import type { Recipe } from '../types/recipe';

const DAY_MS = 24 * 60 * 60 * 1000;

/** What "Cook tonight" means in the Library: done in 45 minutes, and not hard. */
export const COOK_TONIGHT_LIMITS: CookTonightFilters = { maxMinutes: 45, maxEffort: 'Medium' };

/** A recipe counts as new for this long after it was saved. */
export const PICK_NEW_DAYS = 30;
/** A recipe cooked this recently isn't suggested again. */
export const PICK_REST_DAYS = 14;

/** The day a pick belongs to, on the cook's own clock: "2026-11-22". */
export function pickDay(now: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** A number from a piece of text, the same every time (FNV-1a). */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

function within(iso: string | undefined, now: Date, days: number): boolean {
  if (!iso) return false;
  const time = Date.parse(iso);
  return Number.isFinite(time) && now.getTime() - time < days * DAY_MS;
}

/**
 * The recipes "Tonight's pick" may suggest today, in the order "Show me another" walks through them.
 *
 * 1. Saved in the last 30 days, never cooked, and fits "Cook tonight".
 * 2. If there are none: anything not cooked in the last two weeks.
 * 3. If there are still none (everything was cooked recently): anything.
 *
 * The order is shuffled by the date, so it is the same all day and different tomorrow, and doesn't depend on the
 * order the recipes arrive in. With what's at home (`homeNames`, PIN-195), the ones missing fewer ingredients come
 * first, and the date shuffles each group; a recipe with no ingredients to count comes after the rest.
 */
export function tonightsPickCandidates(recipes: Recipe[], now: Date, homeNames?: string[] | null): Recipe[] {
  const fresh = recipes.filter(
    (recipe) =>
      !recipe.last_cooked_at &&
      within(recipe.created_at, now, PICK_NEW_DAYS) &&
      scoreCookTonight(recipe, COOK_TONIGHT_LIMITS) != null,
  );
  const rested = fresh.length > 0 ? fresh : recipes.filter((recipe) => !within(recipe.last_cooked_at, now, PICK_REST_DAYS));
  const pool = rested.length > 0 ? rested : recipes;
  const day = pickDay(now);
  const match = homeNames && homeNames.length > 0 ? pantryMatcher(homeNames) : null;
  const missingCount = (recipe: Recipe) => {
    if (!match) return 0;
    const { total, missing } = match(recipe);
    return total === 0 ? Number.MAX_SAFE_INTEGER : missing.length;
  };
  return pool
    .map((recipe) => ({ recipe, missing: missingCount(recipe), key: hash(`${day}:${recipe.id}`) }))
    .sort((a, b) => a.missing - b.missing || a.key - b.key || a.recipe.id.localeCompare(b.recipe.id))
    .map((row) => row.recipe);
}

/** What was shown as the pick, and on which day, so a reload shows the same one. */
export type TonightsPickMemory = { day: string; recipeId: string };

/**
 * Tonight's pick. The one already shown today stays (while it is still in the library), so reloading, or more
 * recipes loading in, doesn't change it. Null for an empty library.
 */
export function tonightsPick(
  recipes: Recipe[],
  now: Date,
  memory?: TonightsPickMemory | null,
  homeNames?: string[] | null,
): Recipe | null {
  if (memory && memory.day === pickDay(now)) {
    const kept = recipes.find((recipe) => recipe.id === memory.recipeId);
    if (kept) return kept;
  }
  return tonightsPickCandidates(recipes, now, homeNames)[0] ?? null;
}

/** "Show me another": the candidate after the current one, wrapping round. Null when there is no other. */
export function nextTonightsPick(
  recipes: Recipe[],
  now: Date,
  currentId: string | null,
  homeNames?: string[] | null,
): Recipe | null {
  const order = tonightsPickCandidates(recipes, now, homeNames);
  const others = order.filter((recipe) => recipe.id !== currentId);
  if (others.length === 0) return null;
  const index = order.findIndex((recipe) => recipe.id === currentId);
  // The current one may not be a candidate (it was kept from earlier today): start from the top.
  return index < 0 ? others[0] : order[(index + 1) % order.length];
}

/** The recipes cooked in the last `days` days, most recent first: the Library's "Cooked this week" tile. */
export function recipesCookedWithin(recipes: Recipe[], now: Date, days = 7): Recipe[] {
  return recipes
    .filter((recipe) => within(recipe.last_cooked_at, now, days))
    .sort((a, b) => Date.parse(b.last_cooked_at ?? '') - Date.parse(a.last_cooked_at ?? ''));
}

/**
 * What the pick knows about the pantry (PIN-195), from a pantry that is already loaded (the Library never reads it
 * itself). `none`: no pantry, or not read yet, so the card is as it always was. `stale`: the last scan is older than
 * PANTRY_STALE_DAYS, so the count isn't trusted and the card asks for a new scan. `fresh`: what's at home, with the
 * "Always have" staples, for ranking and the count. A pantry typed in by hand, never scanned, counts as fresh.
 */
export type PickPantry = { kind: 'none' } | { kind: 'stale' } | { kind: 'fresh'; homeNames: string[] };

export function pickPantry(items: PantryItem[] | null | undefined, staples: string[], now: Date): PickPantry {
  if (!items || items.length === 0) return { kind: 'none' };
  const latest = Object.values(lastScannedByPlace(items)).sort().at(-1) ?? null;
  const age = daysSince(latest, now.getTime());
  if (age != null && age >= PANTRY_STALE_DAYS) return { kind: 'stale' };
  return { kind: 'fresh', homeNames: pantryHomeNames(items, staples) };
}

/** What's at home, for ranking the pick: only from a fresh pantry. */
export function pickHomeNames(pantry: PickPantry): string[] | null {
  return pantry.kind === 'fresh' ? pantry.homeNames : null;
}

/**
 * The pantry line on the pick card. `count`: "7 of 9 at home", with the missing ingredients for "Add 2 to the list"
 * (none when everything is there). Shown only when at least one ingredient is at home: "0 of 9" is no reward.
 * `stale`: "Update your pantry". Null: nothing to show.
 */
export type PickPantryLine = { kind: 'count'; have: number; total: number; missing: string[] } | { kind: 'stale' };

export function pickPantryLine(recipe: Pick<Recipe, 'ingredients'>, pantry: PickPantry): PickPantryLine | null {
  if (pantry.kind === 'none') return null;
  if (pantry.kind === 'stale') return { kind: 'stale' };
  const { have, total, missing } = pantryMatcher(pantry.homeNames)(recipe);
  return total > 0 && have > 0 ? { kind: 'count', have, total, missing } : null;
}
