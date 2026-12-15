// A copy of shared/lib/ingredientSwaps.ts for the Edge Functions, which cannot import shared/ (PIN-238, ADR 042). Do not edit
// below the marker: copy the file again instead. shareVersionCopies_test.ts fails when the two differ.
// --- copy of shared/lib/ingredientSwaps.ts ---
/**
 * Which ingredients became which, between a recipe as it was and as it is now. Only the change, never the reason: the
 * reason can be an allergy, and this list is also what a shared recipe shows to anyone with the link (ADR 042).
 *
 * The Edge Functions keep an exact copy (supabase/functions/_shared/recipes/ingredientSwaps.ts), because they can't
 * import `shared/`. So this file imports nothing; after a change, copy it again. A Deno test fails until you do.
 */

/** An ingredient row, as far as pairing needs it. */
type Row = { name: string; part?: string | null };

/** One ingredient that became another. `to` null: it was left out. */
export type IngredientSwap = { from: string; to: string | null };

// ── Names ────────────────────────────────────────────────────────────────────

/** Case, punctuation and spacing ignored: "Chicken breast" and "chicken breast," are the same one. */
export function ingredientKey(name: string): string {
  return name
    .toLocaleLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const LATIN_WORD = /^[a-z]+$/;
const NO_PLURAL = new Set(['hummus', 'couscous', 'asparagus', 'molasses', 'swiss', 'citrus', 'grass', 'glass', 'bass']);

function singular(word: string): string {
  if (!LATIN_WORD.test(word) || word.length <= 3 || NO_PLURAL.has(word)) return word;
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (/(oes|ches|shes|sses|xes)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
  return word;
}

/** Lower case, accents and punctuation gone, plurals singular (English only): words to compare. */
export function foodWords(name: string): string[] {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map(singular);
}

/** Words about how an ingredient is cut or bought: a rename that only adds one is not a swap. */
const PREPARATION = new Set([
  'fresh', 'freshly', 'chopped', 'minced', 'diced', 'sliced', 'grated', 'ground', 'large', 'small', 'medium', 'finely',
  'roughly', 'peeled', 'crushed', 'optional', 'to', 'taste', 'for', 'serving', 'garnish', 'room', 'temperature', 'melted',
  'softened', 'and', 'or', 'of', 'about',
]);

const plain = (name: string) => foodWords(name).filter((word) => !PREPARATION.has(word)).sort().join(' ');

export function sameIngredient(a: string, b: string): boolean {
  return ingredientKey(a) === ingredientKey(b) || (plain(a) !== '' && plain(a) === plain(b));
}

/** An ingredient's name in the middle of a phrase: "Heavy cream" → "heavy cream", "BBQ sauce" stays. */
export const inPhrase = (name: string) =>
  /^\p{Lu}\p{Ll}/u.test(name) ? name.charAt(0).toLocaleLowerCase() + name.slice(1) : name;

// ── Parts of a recipe ────────────────────────────────────────────────────────

/** The heading each row belongs to. A row without one after a headed row belongs to that heading. */
export function partOfEachRow(ingredients: readonly Pick<Row, 'part'>[]): (string | null)[] {
  let current: string | null = null;
  return ingredients.map((ingredient) => (current = ingredient.part?.trim() || current));
}

/**
 * The heading to show above each row, or null. A row without one after a headed row belongs to that heading: an app
 * from before headings adds its rows without a part.
 */
export function ingredientHeadings(ingredients: readonly Pick<Row, 'part'>[]): (string | null)[] {
  let shown: string | null = null;
  return partOfEachRow(ingredients).map((part) => {
    if (part === shown) return null;
    shown = part;
    return part;
  });
}

/** The rows in groups, one per heading, each row with its place in the whole list. */
export function groupByHeading<T>(
  rows: readonly T[],
  headings: readonly (string | null)[],
): { heading: string | null; rows: { row: T; index: number }[] }[] {
  const groups: { heading: string | null; rows: { row: T; index: number }[] }[] = [];
  rows.forEach((row, index) => {
    const heading = headings[index] ?? null;
    if (heading !== null || groups.length === 0) groups.push({ heading, rows: [] });
    groups[groups.length - 1].rows.push({ row, index });
  });
  return groups;
}

// ── Pairing ──────────────────────────────────────────────────────────────────

/**
 * Which ingredients became which. Adapting keeps the list's order, so between two ingredients that stayed, the first
 * one gone goes with the first one new ("cream" → "coconut milk"). Extra new ones are not listed: they are additions,
 * not something the cook has to unlearn.
 *
 * A recipe in parts is compared part by part, since butter may go from the sauce and stay in the dough. The same swap
 * in two parts is listed once.
 */
export function pairIngredients(before: readonly Row[], after: readonly Row[]): IngredientSwap[] {
  const partsOf = (list: readonly Row[]) => groupByHeading(list, ingredientHeadings(list));
  const oldParts = partsOf(before);
  const newParts = partsOf(after);
  const sameParts =
    oldParts.length > 1 &&
    oldParts.length === newParts.length &&
    oldParts.every(({ heading }, index) => ingredientKey(heading ?? '') === ingredientKey(newParts[index].heading ?? ''));
  // Put under headings since: pairing goes by place, so it only holds when the rows kept their order.
  if (!sameParts && oldParts.length !== newParts.length && !keptOrder(before, after)) return [];
  if (!sameParts) return pairInOrder(before, after, (name) => after.some((other) => sameIngredient(other.name, name)));

  const count = (list: readonly Row[], name: string) => list.filter((other) => sameIngredient(other.name, name)).length;
  const moved = (name: string) => count(after, name) >= count(before, name);
  const all = oldParts.flatMap(({ rows }, index) =>
    pairInOrder(rows.map(({ row }) => row), newParts[index].rows.map(({ row }) => row), moved),
  );
  const same = (a: string | null, b: string | null) => a === b || (a !== null && b !== null && sameIngredient(a, b));
  return all.filter((swap, index) => !all.slice(0, index).some((other) => same(other.from, swap.from) && same(other.to, swap.to)));
}

/** Whether the ingredients both lists have come in the same order. */
function keptOrder(before: readonly Row[], after: readonly Row[]): boolean {
  const kept = (list: readonly Row[], other: readonly Row[]) =>
    list.filter(({ name }) => other.some((ingredient) => sameIngredient(ingredient.name, name)));
  const old = kept(before, after);
  const now = kept(after, before);
  return old.length === now.length && old.every(({ name }, index) => sameIngredient(name, now[index].name));
}

function pairInOrder(before: readonly Row[], after: readonly Row[], moved: (name: string) => boolean): IngredientSwap[] {
  const swaps: IngredientSwap[] = [];
  let gone: string[] = [];
  let next = 0;
  const flush = (added: string[]) => {
    gone.forEach((from, index) => swaps.push({ from, to: added[index] ?? null }));
    gone = [];
  };
  for (const { name } of before) {
    const at = after.findIndex((ingredient, index) => index >= next && sameIngredient(ingredient.name, name));
    if (at === -1) {
      // Listed somewhere else in the new recipe, so it moved. It didn't go away.
      if (!moved(name)) gone.push(name);
      continue;
    }
    const added = after.slice(next, at).filter(({ name: other }) => !before.some((ingredient) => sameIngredient(ingredient.name, other)));
    flush(added.map((ingredient) => ingredient.name));
    next = at + 1;
  }
  flush(
    after
      .slice(next)
      .filter(({ name: other }) => !before.some((ingredient) => sameIngredient(ingredient.name, other)))
      .map((ingredient) => ingredient.name),
  );
  return swaps;
}
