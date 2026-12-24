import type { UnitSystem } from "@shared/lib/unitSystem";
import type { AvoidMatches } from "@shared/lib/avoidList";
import type { MeasurementSystem } from "@shared/lib/convertMeasurement";
import type { CulinaryUnitLanguage } from "@shared/lib/culinaryUnits";
import { displayedAmountIsPinch, displayIngredientAmount, recipeHasGuessedAmounts, recipeHasUnknownAmounts } from "@shared/lib/displayIngredientAmount";
import { scaleIngredients } from "@shared/lib/ingredientAmounts";
import { alsoUsedIn, ingredientHeadings, repeatsInPlainList, type Repeat } from "@shared/lib/ingredientParts";
import { isRtlRecipeLanguage } from "@shared/lib/recipeLanguages";
import type { Ingredient } from "@shared/types/recipe";

export type IngredientRow = Repeat & {
  key: string;
  name: string;
  /** The amount as the mobile app shows it ("1½ cups", "200 g", "a pinch"), a guess with "≈". Empty when there is none. */
  amount: string;
  /** The amount reads as the word pinch, which mobile highlights. */
  isPinch: boolean;
  avoid: "allergy" | "dislike" | null;
  /** The heading to show above this row ("For the sauce"), on the first row of each part. */
  heading: string | null;
  /** The later parts that use this ingredient too. */
  alsoIn: string[];
};

export type IngredientRowsInput = {
  ingredients: Ingredient[];
  /** The recipe's own count, which the stored amounts are for. */
  recipeServings: number;
  servings: number;
  system: MeasurementSystem;
  unitLanguage: CulinaryUnitLanguage;
  avoid: AvoidMatches | null;
  /** Metric or US weights in Spoons mode (PIN-53). */
  units?: UnitSystem;
};

/**
 * The ingredient rows at the chosen serving count and measuring system, the way the mobile recipe screen
 * (src/components/RecipeView.tsx) builds them: scale every amount from the recipe's own count, then show each one
 * in the chosen system with unit words in the recipe text's language.
 */
export function ingredientRows({ ingredients, recipeServings, servings, system, unitLanguage, avoid, units }: IngredientRowsInput): {
  rows: IngredientRow[];
  hasUnknownAmounts: boolean;
  hasGuessedAmounts: boolean;
} {
  const scaled = scaleIngredients(ingredients, recipeServings, servings);
  const headings = ingredientHeadings(ingredients);
  const alsoIn = alsoUsedIn(ingredients);
  const repeats = repeatsInPlainList(ingredients);
  const rows = scaled.map((ingredient, index) => ({
    key: `${index}-${ingredient.name}`,
    name: ingredient.name,
    amount: displayIngredientAmount(ingredient, { system, language: unitLanguage, units }),
    isPinch: displayedAmountIsPinch(ingredient, { system }),
    avoid: avoid?.byIngredient[index] ?? null,
    heading: headings[index],
    alsoIn: alsoIn[index],
    ...repeats[index],
  }));
  return { rows, hasUnknownAmounts: recipeHasUnknownAmounts(scaled, system), hasGuessedAmounts: recipeHasGuessedAmounts(scaled) };
}

/**
 * The direction to set on an amount. One with words ("2 cups", "2 כוסות", "to taste") follows its own first
 * letter; a bare number ("3", "1½") takes the unit language's, so it lines up with the words around it.
 */
export function amountDirection(amount: string, unitLanguage: CulinaryUnitLanguage): "ltr" | "rtl" | "auto" {
  if (/\p{L}/u.test(amount)) return "auto";
  return isRtlRecipeLanguage(unitLanguage) ? "rtl" : "ltr";
}
