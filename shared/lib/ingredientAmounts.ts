import { applyMeasurementSystem, isImperialWeight, type MeasurementSystem } from './convertMeasurement';
import { roundForKitchen } from './kitchenRounding';
import type { UnitSystem } from './unitSystem';
import type { AmountGuess, Ingredient, IngredientAmount } from '../types/recipe';

const TASTE_UNITS = /^(to taste|al gusto|au goût|nach Geschmack|לפי הטעם|по вкусу|حسب الذوق)$/i;

export function isTasteUnit(unit: string): boolean {
  return TASTE_UNITS.test(unit.trim());
}

export function isValidIngredientAmount(
  amount?: IngredientAmount | null,
): amount is IngredientAmount {
  return Boolean(
    amount &&
      Number.isFinite(amount.quantity) &&
      amount.quantity >= 0 &&
      typeof amount.unit === 'string',
  );
}

/** Reads a stored `{ quantity, unit }` object; returns undefined when malformed. */
export function readIngredientAmount(value: unknown): IngredientAmount | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.quantity !== 'number' || !Number.isFinite(record.quantity) || record.quantity < 0) {
    return undefined;
  }
  if (typeof record.unit !== 'string') return undefined;
  return { quantity: record.quantity, unit: record.unit.trim() };
}

/** Reads a stored guess; undefined unless both sides are real amounts. */
export function readAmountGuess(value: unknown): AmountGuess | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const metric = readIngredientAmount(record.metric);
  const spoons = readIngredientAmount(record.spoons);
  return metric && spoons && metric.quantity > 0 && spoons.quantity > 0 ? { metric, spoons } : undefined;
}

/** What amounts are read from. */
export type AmountFields = Pick<Ingredient, 'quantity' | 'unit' | 'metric' | 'spoons' | 'guess'>;

/** Pinch's guess for an ingredient the source gave no amount for (ADR 047); null when the source gave one. */
export function guessedAmount(ingredient: AmountFields): AmountGuess | null {
  const stated = [ingredient.quantity, ingredient.metric?.quantity, ingredient.spoons?.quantity].some((n) => (n ?? 0) > 0);
  if (stated || isTasteUnit(ingredient.unit)) return null;
  return readAmountGuess(ingredient.guess) ?? null;
}

/**
 * Amount to show for the grams/spoons toggle.
 * Prefers extracted dual amounts; falls back to unit conversion for older recipes. Where the source gave none, it is
 * Pinch's guess, if there is one.
 */
export function pickIngredientAmount(
  written: AmountFields,
  system: MeasurementSystem,
  units: UnitSystem = 'us',
): IngredientAmount {
  const guess = guessedAmount(written);
  const ingredient = guess ? { ...guess.spoons, ...guess } : written;
  if (system === 'metric' && isValidIngredientAmount(ingredient.metric)) {
    return ingredient.metric;
  }
  if (system === 'original' && isValidIngredientAmount(ingredient.spoons)) {
    // A Metric reader gets grams where the spoons side is a weight in ounces (PIN-53).
    if (units === 'metric' && isImperialWeight(ingredient.spoons.unit)) {
      return isValidIngredientAmount(ingredient.metric) && ingredient.metric.quantity > 0
        ? ingredient.metric
        : applyMeasurementSystem(ingredient.spoons.quantity, ingredient.spoons.unit, 'original', units);
    }
    return ingredient.spoons;
  }
  return applyMeasurementSystem(ingredient.quantity, ingredient.unit, system, units);
}

/**
 * Fills missing grams/spoons on translated ingredients from the source recipe, and its heading when the translation
 * has none (better in the recipe's language than a list with no parts).
 * Translations saved before dual amounts existed lack them, so the toggle fell
 * back to unit conversion and showed solids in ml. Dual amounts use canonical
 * English units, so they carry over across languages unchanged.
 */
export function withSourceAmounts<T extends Ingredient>(
  translated: T[],
  source: Pick<Ingredient, 'quantity' | 'metric' | 'spoons' | 'part' | 'guess'>[],
): T[] {
  if (translated.length !== source.length) return translated;
  return translated.map((ingredient, index) => {
    const original = source[index];
    // Same position but a different amount means the cache is stale — leave it.
    if (original.quantity !== ingredient.quantity) return ingredient;
    const metric = isValidIngredientAmount(ingredient.metric) ? ingredient.metric : original.metric;
    const spoons = isValidIngredientAmount(ingredient.spoons) ? ingredient.spoons : original.spoons;
    const part = ingredient.part ?? original.part;
    // Always the recipe's own: a translation is saved without it, and guesses can come later.
    const guess = original.guess ?? ingredient.guess;
    if (metric === ingredient.metric && spoons === ingredient.spoons && part === ingredient.part && guess === ingredient.guess) {
      return ingredient;
    }
    return {
      ...ingredient,
      ...(part ? { part } : {}),
      ...(isValidIngredientAmount(metric) ? { metric } : {}),
      ...(isValidIngredientAmount(spoons) ? { spoons } : {}),
      ...(guess ? { guess } : {}),
    };
  });
}

export function scaleQuantity(quantity: number, factor: number): number {
  return Math.round(quantity * factor * 100) / 100;
}

function scaleOptionalAmount(
  amount: IngredientAmount | undefined,
  factor: number,
): IngredientAmount | undefined {
  if (!isValidIngredientAmount(amount)) return undefined;
  return { quantity: scaleQuantity(amount.quantity, factor), unit: amount.unit };
}

function mapGuess(guess: AmountGuess | undefined, change: (amount: IngredientAmount) => IngredientAmount): { guess?: AmountGuess } {
  return guess ? { guess: { metric: change(guess.metric), spoons: change(guess.spoons) } } : {};
}

/** Scales source + dual amounts together so the toggle stays consistent. */
export function scaleIngredient<T extends Ingredient>(ingredient: T, factor: number): T {
  return {
    ...ingredient,
    quantity: scaleQuantity(ingredient.quantity, factor),
    metric: scaleOptionalAmount(ingredient.metric, factor),
    spoons: scaleOptionalAmount(ingredient.spoons, factor),
    ...mapGuess(ingredient.guess, (amount) => ({ quantity: scaleQuantity(amount.quantity, factor), unit: amount.unit })),
  };
}

function roundAmountForKitchen(amount: IngredientAmount | undefined, name: string): IngredientAmount | undefined {
  return amount && { quantity: roundForKitchen(amount.quantity, amount.unit, name), unit: amount.unit };
}

/** A scaled amount, rounded to what a kitchen can measure (6.33 g salt → 6 g, 2.11 eggs → 2). */
function roundIngredientForKitchen<T extends Ingredient>(ingredient: T): T {
  return {
    ...ingredient,
    quantity: roundForKitchen(ingredient.quantity, ingredient.unit, ingredient.name),
    metric: roundAmountForKitchen(ingredient.metric, ingredient.name),
    spoons: roundAmountForKitchen(ingredient.spoons, ingredient.name),
    ...mapGuess(ingredient.guess, (amount) => ({
      quantity: roundForKitchen(amount.quantity, amount.unit, ingredient.name),
      unit: amount.unit,
    })),
  };
}

/**
 * The ingredients for `target` servings, as the cook sees them: scaled from the recipe's own amounts, then rounded
 * to what a kitchen can measure. At the recipe's own servings the amounts stay as written. Always scale from the
 * recipe's amounts, never from an earlier result, so the rounding doesn't add up: 18 → 19 → 18 gives back the
 * original. To store an amount at the recipe's servings (a swap), use the exact `scaleIngredient`.
 */
export function scaleIngredients<T extends Ingredient>(
  ingredients: T[],
  baseServings: number,
  target: number,
): T[] {
  const factor = target / Math.max(1, baseServings);
  return ingredients.map((ingredient) => {
    const scaled = scaleIngredient(ingredient, factor);
    return factor === 1 ? scaled : roundIngredientForKitchen(scaled);
  });
}
