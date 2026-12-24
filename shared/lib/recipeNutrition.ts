import type { Recipe, RecipeNutrition } from '../types/recipe';
import { RECIPE_LIMITS } from './recipeLimits';

const KEYS = ['protein_g', 'carbs_g', 'fat_g'] as const;

/**
 * The stored shape in whole grams, or null (PIN-80). Use on anything read from storage, a backup
 * or a share: the database CHECK mirrors it.
 */
export function parseRecipeNutrition(value: unknown): RecipeNutrition | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const out: Partial<RecipeNutrition> = {};
  for (const key of KEYS) {
    const amount = record[key];
    if (typeof amount !== 'number' || !Number.isFinite(amount)) return null;
    const grams = Math.round(amount);
    if (grams < 0 || grams > RECIPE_LIMITS.nutritionGramsMax) return null;
    out[key] = grams;
  }
  return out as RecipeNutrition;
}

/**
 * The macros to show, or null. They are a split of Pinch's calorie estimate, so a recipe without
 * calories, or with calories the user set by hand, shows none (until "reset to Pinch's estimate").
 */
export function recipeNutritionOf(
  recipe: Pick<Recipe, 'calories' | 'nutrition' | 'locked_fields'>,
): RecipeNutrition | null {
  if (recipe.calories == null) return null;
  if (recipe.locked_fields?.includes('calories')) return null;
  return parseRecipeNutrition(recipe.nutrition);
}

export interface NutritionDisplay {
  /** Fixed: one serving of the recipe as written. */
  perServing: RecipeNutrition;
  /** For the servings chosen on the stepper. */
  total: RecipeNutrition;
}

/** "High protein" means at least this many grams in one serving (PIN-166). The Hub asks the database for the same. */
export const HIGH_PROTEIN_GRAMS = 30;

/** Protein in one serving, rounded as the recipe page shows it, or null when Pinch has no estimate to show. */
export function proteinPerServing(
  recipe: Pick<Recipe, 'calories' | 'nutrition' | 'locked_fields' | 'servings'>,
): number | null {
  const nutrition = recipeNutritionOf(recipe);
  return nutrition ? Math.round(nutrition.protein_g / Math.max(1, recipe.servings)) : null;
}

/** Calories in a gram of each macro (the Atwater factors). */
const CALORIES_PER_GRAM: RecipeNutrition = { protein_g: 4, carbs_g: 4, fat_g: 9 };

export interface MacroCalorieShares {
  protein: number;
  carbs: number;
  fat: number;
}

/**
 * How the calories split between protein, carbs and fat, as fractions that add up to 1, for the bar under the
 * per-serving numbers. Null when the macros add up to no calories at all.
 */
export function macroCalorieShares(nutrition: RecipeNutrition): MacroCalorieShares | null {
  const protein = nutrition.protein_g * CALORIES_PER_GRAM.protein_g;
  const carbs = nutrition.carbs_g * CALORIES_PER_GRAM.carbs_g;
  const fat = nutrition.fat_g * CALORIES_PER_GRAM.fat_g;
  const sum = protein + carbs + fat;
  if (!(sum > 0)) return null;
  return { protein: protein / sum, carbs: carbs / sum, fat: fat / sum };
}

/** Like getCalorieDisplay: per serving stays, the total scales with the chosen servings. */
export function getNutritionDisplay(
  nutrition: RecipeNutrition | null | undefined,
  recipeServings: number,
  activeServings: number,
): NutritionDisplay | null {
  const stored = parseRecipeNutrition(nutrition);
  if (!stored) return null;
  const servings = Math.max(1, recipeServings);
  const scale = (factor: number): RecipeNutrition => ({
    protein_g: Math.round((stored.protein_g / servings) * factor),
    carbs_g: Math.round((stored.carbs_g / servings) * factor),
    fat_g: Math.round((stored.fat_g / servings) * factor),
  });
  return { perServing: scale(1), total: scale(Math.max(0, activeServings)) };
}
