import { CulinaryUnitLanguage } from './culinaryUnits';
import { type AmountFields, guessedAmount, isTasteUnit, pickIngredientAmount } from './ingredientAmounts';
import { type MeasurementSystem } from './convertMeasurement';
import { formatQuantity, quantityReadsAsPinch } from './formatQuantity';
import type { UnitSystem } from './unitSystem';

/** In front of an amount Pinch guessed because the source gave none (ADR 047). The same in every language. */
const GUESS_MARK = '≈';

/** True when there is no amount to show, from the source or guessed — show a blank, not "0 tsp". */
export function ingredientAmountIsUnknown(
  ingredient: AmountFields,
  system: MeasurementSystem = 'original',
): boolean {
  if (isTasteUnit(ingredient.unit)) return false;
  const amount = pickIngredientAmount(ingredient, system);
  if (isTasteUnit(amount.unit)) return false;
  return !Number.isFinite(amount.quantity) || amount.quantity <= 0;
}

export function recipeHasUnknownAmounts(
  ingredients: AmountFields[],
  system: MeasurementSystem = 'original',
): boolean {
  return ingredients.some((ingredient) => ingredientAmountIsUnknown(ingredient, system));
}

/** Some amounts are Pinch's guesses, so the list needs the line that says what "≈" means. */
export function recipeHasGuessedAmounts(ingredients: AmountFields[]): boolean {
  return ingredients.some((ingredient) => guessedAmount(ingredient) !== null);
}

/** Renders an ingredient amount, preferring extracted grams/spoons when present. A guess reads "≈ 180 ml". */
export function displayIngredientAmount(
  ingredient: AmountFields,
  options?: {
    system?: MeasurementSystem;
    language?: CulinaryUnitLanguage | null;
    /** Metric or US weights in Spoons mode (PIN-53). Default US, as before the setting existed. */
    units?: UnitSystem;
  },
): string {
  const system = options?.system ?? 'original';
  const amount = pickIngredientAmount(ingredient, system, options?.units);
  if (isTasteUnit(ingredient.unit) || isTasteUnit(amount.unit)) {
    return (amount.unit || ingredient.unit).trim();
  }
  if (ingredientAmountIsUnknown(ingredient, system)) {
    return '';
  }
  const text = formatQuantity(amount.quantity, amount.unit, options?.language);
  return text && guessedAmount(ingredient) ? `${GUESS_MARK} ${text}` : text;
}

/** True when the visible amount will be the word pinch (after scale / unit pick). */
export function displayedAmountIsPinch(
  ingredient: AmountFields,
  options?: {
    system?: MeasurementSystem;
  },
): boolean {
  const system = options?.system ?? 'original';
  const amount = pickIngredientAmount(ingredient, system);
  if (isTasteUnit(ingredient.unit) || isTasteUnit(amount.unit)) return false;
  if (ingredientAmountIsUnknown(ingredient, system)) return false;
  return quantityReadsAsPinch(amount.quantity, amount.unit);
}
