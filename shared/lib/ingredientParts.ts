import { ingredientKey } from './remixDiff';
import type { Ingredient } from '../types/recipe';

/**
 * A recipe made of parts ("For the dough", "For the sauce") lists its ingredients under headings. Each row carries
 * its heading as `part`; a recipe with one plain list has none. Every part stays complete, so the same ingredient can
 * be listed twice, and its first row says where else it is used. In a plain list the repeat is shown under the first
 * row instead, as "+ 1 tbsp" (repeatsInPlainList, repeatAmount).
 */

type PartRow = Pick<Ingredient, 'name' | 'part'>;

/**
 * The heading to show above each row, or null. A row without one after a headed row belongs to that heading: an app
 * from before headings adds its rows without a part.
 */
export function ingredientHeadings(ingredients: readonly Pick<Ingredient, 'part'>[]): (string | null)[] {
  let shown: string | null = null;
  return partOfEachRow(ingredients).map((part) => {
    if (part === shown) return null;
    shown = part;
    return part;
  });
}

function partOfEachRow(ingredients: readonly Pick<Ingredient, 'part'>[]): (string | null)[] {
  let current: string | null = null;
  return ingredients.map((ingredient) => (current = ingredient.part?.trim() || current));
}

/** "olive oil, divided" and "Olive oil (for frying)" are both olive oil. */
function sharedKey(name: string): string {
  return ingredientKey(name.split(/[,،(]/)[0]) || ingredientKey(name);
}

/**
 * For each row, the headings of the later parts that use the same ingredient, so the cook gets enough of it out.
 * Empty on the later rows: they already sit under their own heading.
 */
export function alsoUsedIn(ingredients: readonly PartRow[]): string[][] {
  const parts = partOfEachRow(ingredients);
  if (new Set(parts).size < 2) return ingredients.map(() => []);
  const firstRow = new Map<string, number>();
  const also: string[][] = ingredients.map(() => []);
  ingredients.forEach((ingredient, index) => {
    const key = sharedKey(ingredient.name ?? '');
    const part = parts[index];
    if (!key) return;
    const first = firstRow.get(key);
    if (first === undefined) firstRow.set(key, index);
    else if (part && part !== parts[first] && !also[first].includes(part)) also[first].push(part);
  });
  return also;
}

export type Repeat = {
  /** The earlier row that names the same ingredient: this one is shown under it. Null for a row of its own. */
  repeatOf: number | null;
  /** What this row's name adds to that one's: "for marinade" in "soy sauce (for marinade)". */
  note: string | null;
};

/**
 * In a recipe without headings nothing says why an ingredient is listed twice, so the list shows it once, with each
 * further amount under the first. The amounts are never added up: "soy sauce, divided" may already count the "soy
 * sauce (for marinade)" below it. A recipe with headings keeps every row where its part needs it.
 */
export function repeatsInPlainList(ingredients: readonly PartRow[]): Repeat[] {
  const plain = partOfEachRow(ingredients).every((part) => part === null);
  const firstRow = new Map<string, number>();
  return ingredients.map((ingredient, index) => {
    const name = ingredient.name ?? '';
    const key = sharedKey(name);
    const first = plain && key ? firstRow.get(key) : undefined;
    if (first === undefined) {
      if (key) firstRow.set(key, index);
      return { repeatOf: null, note: null };
    }
    const note = noteOf(name);
    return { repeatOf: first, note: note === noteOf(ingredients[first].name ?? '') ? null : note };
  });
}

/**
 * The amount of a repeat as shown under the first: "+ 1 tbsp". One with a note ("½ cup", "for marinade") has no plus,
 * because it can be a share of the amount above it.
 */
export function repeatAmount(amount: string, note: string | null): string {
  return amount && !note ? `+ ${amount}` : amount;
}

/** The words after the ingredient itself: "minced" in "garlic, minced", "for frying" in "oil (for frying)". */
function noteOf(name: string): string | null {
  const start = name.search(/[,،(]/);
  if (start < 0) return null;
  const rest = name.slice(start + 1).trim();
  return (name[start] === '(' ? rest.replace(/\)$/, '') : rest).trim() || null;
}

/** "For the chicken", "Para el pollo", "Для курицы": reads on from "also". */
const STARTS_WITH_FOR = /^(for|para|для|pour|für|per)\s/i;

/**
 * The tag on an ingredient another part uses too: "also for the chicken", or "also in Sauce" for a heading that
 * doesn't start with "for". Null when no other part uses it.
 */
export function alsoUsedInLabel(
  t: (key: string, options: { part: string }) => string,
  parts: readonly string[],
): string | null {
  if (parts.length === 0) return null;
  const startsWithFor = (part: string) => STARTS_WITH_FOR.test(part);
  const readOn = (part: string) => (part === part.toUpperCase() ? part.toLowerCase() : part[0].toLowerCase() + part.slice(1));
  const list = parts.map((part) => (startsWithFor(part) ? readOn(part) : part)).join(', ');
  return t(startsWithFor(parts[0]) ? 'recipe.alsoForPart' : 'recipe.alsoInPart', { part: list });
}

/** The rows in groups, one per heading, each row with its place in the whole list. */
export function groupByHeading<T>(rows: readonly T[], headings: readonly (string | null)[]): { heading: string | null; rows: { row: T; index: number }[] }[] {
  const groups: { heading: string | null; rows: { row: T; index: number }[] }[] = [];
  rows.forEach((row, index) => {
    const heading = headings[index] ?? null;
    if (heading !== null || groups.length === 0) groups.push({ heading, rows: [] });
    groups[groups.length - 1].rows.push({ row, index });
  });
  return groups;
}
