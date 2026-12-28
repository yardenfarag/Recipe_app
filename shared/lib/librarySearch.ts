/**
 * The Library's search box (PIN-118, ADR 053). Two searches make one list:
 *
 *  - by words, on the device: every word is in the title, ingredients or tags. At once, and offline.
 *  - by meaning, on the server (`search-library`): "something creamy with chickpeas", in any of the five languages.
 *
 * Both keep the conditions in what was typed ("without eggs", "under 30 minutes": searchConditions.ts). What the words
 * find comes first, so the list on screen never moves when the rest arrives below it.
 */

import { matchesRecipeSearch, parseRecipeSearch, type RecipeSearch } from './recipeSearch';
import {
  fitsSearchConditions,
  hasSearchConditions,
  leavesSomethingOut,
  readSearchConditions,
  type ConditionRecipe,
  type SearchConditions,
} from './searchConditions';

export type LibrarySearch = {
  /** Everything typed. */
  all: RecipeSearch;
  /** Without the words that are conditions. */
  rest: RecipeSearch;
  conditions: SearchConditions;
  conditional: boolean;
};

/** Reads what was typed. Call once per query. */
export function parseLibrarySearch(query: string): LibrarySearch {
  const conditions = readSearchConditions(query);
  const all = parseRecipeSearch(query);
  return { all, rest: parseRecipeSearch(conditions.text), conditions, conditional: hasSearchConditions(conditions) };
}

/** By words. `haystack` and `title` are lower-cased. */
export function matchesByWords(search: LibrarySearch, recipe: ConditionRecipe, haystack: string, title: string): boolean {
  const { all, rest, conditions, conditional } = search;
  if (!conditional) return matchesRecipeSearch(haystack, all);
  // "No-bake cheesecake" is found by its own name, whatever its labels say.
  if (title.includes(all.phrase)) return true;
  // So is "vegan soup" by its words. Not "without eggs", whose words would find the eggs.
  if (!leavesSomethingOut(conditions) && matchesRecipeSearch(haystack, all)) return true;
  return matchesRecipeSearch(haystack, rest) && fitsSearchConditions(recipe, conditions);
}

/** One answer of `search-library`. `score`: how near its meaning is, 1 at most. */
export type MeaningHit = { id: string; score: number };

/** How far behind the best answer another may be, and how many are shown. Set with the eval (ADR 053). */
export const MEANING_MARGIN = 0.2;
export const MEANING_MOST = 12;

/**
 * The answers worth showing, best first. A search by meaning always has some answer, so it is cut twice: the server
 * drops what is far from the search, and here goes what is far behind the best one that keeps the conditions, which
 * the server doesn't know.
 */
export function pickByMeaning<T extends ConditionRecipe>(
  search: LibrarySearch,
  hits: readonly MeaningHit[],
  recipeOf: (id: string) => T | undefined,
  { margin, most } = { margin: MEANING_MARGIN, most: MEANING_MOST },
): T[] {
  const kept = [...hits]
    .sort((a, b) => b.score - a.score)
    .flatMap(({ id, score }) => {
      const recipe = recipeOf(id);
      return recipe && (!search.conditional || fitsSearchConditions(recipe, search.conditions)) ? [{ recipe, score }] : [];
    });
  return kept.filter(({ score }) => score >= kept[0].score - margin).slice(0, most).map(({ recipe }) => recipe);
}

/** The longest text `search-library` takes. */
export const MAX_SEARCH_CHARS = 200;

/**
 * What to search by meaning, or null when the words are enough: a single word that finds something is already answered,
 * at once. One that finds nothing may be in another language than the recipe ("galletas", "cookies").
 */
export function meaningQuery(query: string, wordsFindSomething: boolean): string | null {
  const text = query.replace(/\s+/g, ' ').trim().slice(0, MAX_SEARCH_CHARS);
  // Only conditions ("vegan under 30 minutes"), or only words like "something with": nothing to mean.
  if (text.length < 3 || parseRecipeSearch(readSearchConditions(text).text).words.length === 0) return null;
  return text.includes(' ') || !wordsFindSomething ? text : null;
}
