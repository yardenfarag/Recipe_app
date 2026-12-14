import { applyMeasurementSystem, isImperialWeight, type MeasurementSystem } from './convertMeasurement';
import { roundForKitchen } from './kitchenRounding';
import type { UnitSystem } from './unitSystem';
import type { Ingredient, IngredientAmount } from '../types/recipe';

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

/**
 * Amount to show for the grams/spoons toggle.
 * Prefers extracted dual amounts; falls back to unit conversion for older recipes.
 */
export function pickIngredientAmount(
  ingredient: Pick<Ingredient, 'quantity' | 'unit' | 'metric' | 'spoons'>,
  system: MeasurementSystem,
  units: UnitSystem = 'us',
): IngredientAmount {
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
  source: Pick<Ingredient, 'quantity' | 'metric' | 'spoons' | 'part'>[],
): T[] {
  if (translated.length !== source.length) return translated;
  return translated.map((ingredient, index) => {
    const original = source[index];
    // Same position but a different amount means the cache is stale — leave it.
    if (original.quantity !== ingredient.quantity) return ingredient;
    const metric = isValidIngredientAmount(ingredient.metric) ? ingredient.metric : original.metric;
    const spoons = isValidIngredientAmount(ingredient.spoons) ? ingredient.spoons : original.spoons;
    const part = ingredient.part ?? original.part;
    if (metric === ingredient.metric && spoons === ingredient.spoons && part === ingredient.part) return ingredient;
    return {
      ...ingredient,
      ...(part ? { part } : {}),
      ...(isValidIngredientAmount(metric) ? { metric } : {}),
      ...(isValidIngredientAmount(spoons) ? { spoons } : {}),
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

/** Scales source + dual amounts together so the toggle stays consistent. */
export function scaleIngredient<T extends Ingredient>(ingredient: T, factor: number): T {
  return {
    ...ingredient,
    quantity: scaleQuantity(ingredient.quantity, factor),
    metric: scaleOptionalAmount(ingredient.metric, factor),
    spoons: scaleOptionalAmount(ingredient.spoons, factor),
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
