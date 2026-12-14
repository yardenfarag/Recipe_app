import type { MeasurementSystem } from './convertMeasurement';
import { convertStepAmounts } from './convertStepAmounts';
import { convertStepUnits } from './convertStepUnits';
import type { CulinaryUnitLanguage } from './culinaryUnits';
import type { UnitSystem } from './unitSystem';
import type { Ingredient } from '../types/recipe';

/**
 * A step as the reader sees it: amounts in their spoons-or-grams choice (`convertStepAmounts`), then temperatures and
 * pan sizes in their Metric-or-US choice (`convertStepUnits`). Display only.
 *
 * `scale` is the servings on screen over the recipe's own, so the amounts agree with the ingredient list. `ingredients`
 * are the recipe's own, not scaled.
 */
export function displayStepText(
  text: string,
  ingredients: Ingredient[],
  system: MeasurementSystem,
  language: CulinaryUnitLanguage | null,
  units: UnitSystem,
  scale = 1,
): string {
  return convertStepUnits(convertStepAmounts(text, ingredients, system, language, units, scale), units, language);
}
