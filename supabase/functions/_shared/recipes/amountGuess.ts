/**
 * Pinch's guess at an amount the source never gave (ADR 047), kept on the ingredient as `guess`. The ingredient's own
 * quantity stays 0, so what the source said is never mixed up with a guess: a check, a translation or a remix still
 * reads "no amount". The apps show a guess as "≈ 180 ml" (shared/lib/ingredientAmounts.ts).
 *
 * This file reads and carries guesses; enrich/guessAmounts.ts makes them.
 */

import { canonicalUnitKey } from './culinaryUnits.ts';
import { type IngredientAmount, parseIngredientAmount } from './ingredientAmounts.ts';
import { RECIPE_LIMITS } from './recipeLimits.ts';

export interface AmountGuess {
  /** g, kg, ml, liter, or a count. */
  metric: IngredientAmount;
  /** cup, tbsp, tsp, pinch, or a count. Food that is weighed, like meat and pasta, has the metric amount here too. */
  spoons: IngredientAmount;
}

/** Mirrored by public.recipe_has_blank_amounts (migration 20261224090000). */
const TASTE_UNITS = /^(to taste|al gusto|au goût|nach Geschmack|לפי הטעם|по вкусу|حسب الذوق)$/i;

const COUNTS = ['', 'pinch', 'clove', 'slice', 'can', 'package', 'stick'];
const METRIC_UNITS = new Set(['g', 'kg', 'ml', 'liter', ...COUNTS]);
const SPOON_UNITS = new Set(['cup', 'tbsp', 'tsp', ...COUNTS]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function side(value: unknown, units: Set<string>): IngredientAmount | null {
  const amount = parseIngredientAmount(value);
  if (!amount) return null;
  const quantity = Math.round(amount.quantity * 100) / 100;
  const unit = canonicalUnitKey(amount.unit);
  return quantity > 0 && quantity <= RECIPE_LIMITS.quantityMax && units.has(unit) ? { quantity, unit } : null;
}

/**
 * A guess with both sides in units the apps can show, or null. Without a usable `spoons` ("1 lb" of shrimp, "2 drops")
 * the metric amount stands for both, as for an ingredient the source gave in grams only.
 */
export function readAmountGuess(value: unknown): AmountGuess | null {
  if (!isRecord(value)) return null;
  const metric = side(value.metric, METRIC_UNITS);
  return metric ? { metric, spoons: side(value.spoons, SPOON_UNITS) ?? metric } : null;
}

/** The source gave no amount: not a number, and not "to taste". */
export function hasNoAmount(row: unknown): boolean {
  if (!isRecord(row) || typeof row.name !== 'string' || !row.name.trim()) return false;
  if (typeof row.unit === 'string' && TASTE_UNITS.test(row.unit.trim())) return false;
  const stated = (value: unknown) => typeof value === 'number' && value > 0;
  return !stated(row.quantity) && ![row.metric, row.spoons].some((amount) => isRecord(amount) && stated(amount.quantity));
}

/** The rows (0-based) with neither an amount nor a guess. */
export function blankAmountRows(ingredients: unknown): number[] {
  if (!Array.isArray(ingredients)) return [];
  return ingredients.flatMap((row, index) => (hasNoAmount(row) && !readAmountGuess(row.guess) ? [index] : []));
}

const key = (value: unknown) => (typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g, ' ') : '');

/**
 * A recipe rewritten from another (a remix, a kitchen adaptation) keeps the guesses of the ingredients it kept:
 * matched by heading and name, then by name, each used once. Scaled when the servings changed.
 */
export function withGuessesFrom<T extends { name: string; part?: string }>(
  ingredients: T[],
  servings: number,
  from: { ingredients: readonly { name: string; part?: string; guess?: AmountGuess }[]; servings: number },
): (T & { guess?: AmountGuess })[] {
  const left = from.ingredients.filter((row) => row.guess);
  if (left.length === 0) return ingredients;
  const factor = servings > 0 && from.servings > 0 ? servings / from.servings : 1;
  const scaled = (amount: IngredientAmount) => ({ ...amount, quantity: amount.quantity * factor });
  return ingredients.map((row) => {
    if (!hasNoAmount(row)) return row;
    const sameName = (old: { name: string }) => key(old.name) === key(row.name);
    let at = left.findIndex((old) => sameName(old) && key(old.part) === key(row.part));
    if (at < 0) at = left.findIndex(sameName);
    if (at < 0) return row;
    const [{ guess }] = left.splice(at, 1);
    const kept = readAmountGuess({ metric: scaled(guess!.metric), spoons: scaled(guess!.spoons) });
    return kept ? { ...row, guess: kept } : row;
  });
}

/** A translation is saved without guesses; its rows are the recipe's rows in the same order. */
export function withGuessesByRow(translated: unknown, source: unknown): unknown {
  if (!Array.isArray(translated) || !Array.isArray(source) || translated.length !== source.length) return translated;
  return translated.map((row, index) => {
    const guess = isRecord(source[index]) ? readAmountGuess(source[index].guess) : null;
    return guess && hasNoAmount(row) ? { ...row, guess } : row;
  });
}
