import type { Ingredient } from '../types/recipe';

/**
 * What a remix take changed in the ingredient list, for the side-by-side view (PIN-204). Ingredients are matched by
 * name (case, punctuation and spacing ignored), so "Chicken breast" and "chicken breast," are the same one. The model
 * renames freely, so a swap shows as one removed and one new row; `key_swaps` on the take says which goes with which.
 */

export type IngredientChange =
  | { kind: 'same'; ingredient: Ingredient }
  /** Same ingredient, another amount or unit. */
  | { kind: 'changed'; ingredient: Ingredient; before: Ingredient }
  | { kind: 'added'; ingredient: Ingredient }
  | { kind: 'removed'; ingredient: Ingredient };

export function ingredientKey(name: string): string {
  return name
    .toLocaleLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sameAmount(a: Ingredient, b: Ingredient): boolean {
  return a.quantity === b.quantity && ingredientKey(a.unit) === ingredientKey(b.unit);
}

/**
 * The take's ingredients in its own order, each marked same, changed or added, followed by the original's
 * ingredients the take dropped.
 */
export function diffIngredients(original: Ingredient[], remixed: Ingredient[]): IngredientChange[] {
  const before = new Map<string, Ingredient[]>();
  for (const ingredient of original) {
    const key = ingredientKey(ingredient.name);
    before.set(key, [...(before.get(key) ?? []), ingredient]);
  }

  // An ingredient listed under two headings goes with the one under the same heading, so those are matched first.
  const matched = new Map<Ingredient, Ingredient>();
  for (const samePart of [true, false]) {
    for (const ingredient of remixed) {
      if (matched.has(ingredient)) continue;
      const left = before.get(ingredientKey(ingredient.name)) ?? [];
      const at = left.findIndex((row) => !samePart || ingredientKey(row.part ?? '') === ingredientKey(ingredient.part ?? ''));
      if (at >= 0) matched.set(ingredient, left.splice(at, 1)[0]);
    }
  }

  const changes: IngredientChange[] = remixed.map((ingredient) => {
    const match = matched.get(ingredient);
    if (!match) return { kind: 'added', ingredient };
    return sameAmount(match, ingredient) ? { kind: 'same', ingredient } : { kind: 'changed', ingredient, before: match };
  });

  for (const left of before.values()) {
    for (const ingredient of left) changes.push({ kind: 'removed', ingredient });
  }
  return changes;
}

/** How many rows of each kind, for a line such as "3 new, 2 removed". */
export function countChanges(changes: IngredientChange[]): Record<IngredientChange['kind'], number> {
  const counts = { same: 0, changed: 0, added: 0, removed: 0 };
  for (const change of changes) counts[change.kind] += 1;
  return counts;
}
