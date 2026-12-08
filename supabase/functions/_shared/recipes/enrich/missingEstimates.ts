/**
 * Calories, cooking time, cost and effort on every full recipe (Dec 2026).
 *
 * The extraction model returns them with the recipe, but it often leaves some out: about a third of video
 * recipes came back without calories or time. A full recipe missing any of them gets them from the
 * `recipe_estimates` task (recipeEstimates.ts), the one a hand edit uses, so they're estimated the same way.
 *
 * extract-recipe fills them before it answers; fill-recipe-estimates sweeps Library recipes and Hub cards
 * that still lack them (the call ran out of time or failed, or they were saved before this).
 */

import type { LlmUsageSnapshot } from '../../llm/pricing.ts';
import { MIN_ESTIMATED_TOTAL_CALORIES } from '../calories.ts';
import type { RecipeNutrition } from '../nutrition.ts';
import type { CostEstimate, EffortLevel, Ingredient, Instruction } from '../recipeEditTypes.ts';
import type { EstimateInput, EstimateValues } from '../recipeEstimates.ts';

export const ESTIMATE_FIELDS = ['calories', 'estimated_time_minutes', 'cost_estimate', 'effort_level'] as const;
export type MissingEstimateField = (typeof ESTIMATE_FIELDS)[number];

export interface EstimatedRecipe {
  calories?: number | null;
  estimated_time_minutes?: number | null;
  cost_estimate?: string | null;
  effort_level?: string | null;
}

/** A total the model wrote instead of an estimate: 0 or 1 kcal for a whole recipe (MIN_ESTIMATED_TOTAL_CALORIES). */
export function isPlaceholderCalories(calories: unknown): boolean {
  return typeof calories === 'number' && calories < MIN_ESTIMATED_TOTAL_CALORIES;
}

/**
 * The four fields the recipe lacks, leaving out any the cook set by hand (`locked_fields`). A placeholder calorie
 * count and a time of 0 are missing too: the extraction model writes 0 when it can't work the total out ("amounts
 * are unspecified"), which showed "0 kcal" on 151 Library recipes and 175 Hub cards (Dec 2026).
 */
export function missingEstimates(recipe: EstimatedRecipe, locked: readonly string[] = []): MissingEstimateField[] {
  return ESTIMATE_FIELDS.filter((field) => {
    const value = recipe[field];
    if (field === 'calories' && isPlaceholderCalories(value)) return true;
    return value == null || value === '' || (typeof value === 'number' && value <= 0);
  }).filter((field) => !locked.includes(field));
}

/** An extraction's placeholder calories (and the 0/0/0 macros that come with them) are no estimate: drop them. */
export function withoutPlaceholderCalories<T extends object>(recipe: T): T {
  if (!isPlaceholderCalories((recipe as { calories?: unknown }).calories)) return recipe;
  return { ...recipe, calories: undefined, protein_g: undefined, carbs_g: undefined, fat_g: undefined } as T;
}

/** Columns to write. Only fields the model settled with a value; reasoning and macros ride with theirs. */
export interface EstimatePatch {
  calories?: number;
  calories_reasoning?: string | null;
  nutrition?: RecipeNutrition | null;
  estimated_time_minutes?: number;
  time_reasoning?: string | null;
  cost_estimate?: CostEstimate;
  effort_level?: EffortLevel;
}

export function estimatePatch(values: EstimateValues): EstimatePatch {
  const patch: EstimatePatch = {};
  if (values.calories?.calories != null) {
    patch.calories = values.calories.calories;
    patch.calories_reasoning = values.calories.reasoning;
    patch.nutrition = values.calories.nutrition;
  }
  if (values.estimated_time_minutes?.minutes != null) {
    patch.estimated_time_minutes = values.estimated_time_minutes.minutes;
    patch.time_reasoning = values.estimated_time_minutes.reasoning;
  }
  if (values.cost_estimate) patch.cost_estimate = values.cost_estimate;
  if (values.effort_level) patch.effort_level = values.effort_level;
  return patch;
}

/** The fields a patch fills, in ESTIMATE_FIELDS order. */
export function patchedFields(patch: EstimatePatch): MissingEstimateField[] {
  return ESTIMATE_FIELDS.filter((field) => patch[field] !== undefined);
}

export interface EstimateSource {
  title: string;
  servings: number;
  ingredients: unknown;
  instructions: unknown;
}

export type EstimateFn = (input: EstimateInput) => Promise<{ values: EstimateValues; usage: LlmUsageSnapshot | null }>;

/** Asks the model for `fields` only. Throws when the call fails. */
export async function estimateMissing(
  source: EstimateSource,
  fields: MissingEstimateField[],
  estimate: EstimateFn,
  timeoutMs?: number,
): Promise<{ patch: EstimatePatch; usage: LlmUsageSnapshot | null }> {
  if (fields.length === 0) return { patch: {}, usage: null };
  const { values, usage } = await estimate({
    title: source.title,
    servings: Number(source.servings) > 0 ? Number(source.servings) : 1,
    ingredients: Array.isArray(source.ingredients) ? (source.ingredients as Ingredient[]) : [],
    instructions: Array.isArray(source.instructions) ? (source.instructions as Instruction[]) : [],
    fields,
    amountRows: [],
    timeoutMs,
  });
  return { patch: estimatePatch(values), usage };
}
