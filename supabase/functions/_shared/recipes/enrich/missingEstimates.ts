/**
 * Calories, cooking time, cost, effort and tags on every full recipe (Dec 2026).
 *
 * The extraction model returns them with the recipe, but it often leaves some out: about a third of video
 * recipes came back without calories or time. A full recipe missing any of them gets them from the
 * `recipe_estimates` task (recipeEstimates.ts), the one a hand edit uses, so they're estimated the same way.
 *
 * extract-recipe fills them before it answers; fill-recipe-estimates sweeps Library recipes and Hub cards
 * that still lack them (the call ran out of time or failed, or they were saved before this).
 *
 * Servings too, when the source didn't say how many the recipe feeds: the model then writes 1, and "per serving"
 * shows the whole pot (servingsLookUnstated).
 *
 * Tags too: the model sometimes returns none, and without them a recipe is in no tag-based list on pinch-app.io/recipes.
 * Except where none is on purpose (tagsLeftOut).
 */

import type { LlmUsageSnapshot } from '../../llm/pricing.ts';
import { MIN_ESTIMATED_TOTAL_CALORIES, SINGLE_PORTION_MAX_CALORIES } from '../calories.ts';
import type { RecipeNutrition } from '../nutrition.ts';
import type { CostEstimate, EffortLevel, Ingredient, Instruction } from '../recipeEditTypes.ts';
import type { EstimateInput, EstimateValues } from '../recipeEstimates.ts';
import { resolveRecipeSourceLanguage } from '../recipeSourceLanguage.ts';
import { normalizeRecipeTags } from '../tags.ts';
import { APP_LANGUAGES } from '../translationTargets.ts';

export const ESTIMATE_FIELDS = [
  'calories',
  'estimated_time_minutes',
  'cost_estimate',
  'effort_level',
  'tags',
  'servings',
] as const;
export type MissingEstimateField = (typeof ESTIMATE_FIELDS)[number];

export interface EstimatedRecipe {
  servings?: number | null;
  calories?: number | null;
  estimated_time_minutes?: number | null;
  cost_estimate?: string | null;
  effort_level?: string | null;
  tags?: string[] | null;
  /** Set on a treat for a dog or a cat (ADR 044). */
  treat_for?: string[] | null;
  /** Set, even to [], on a recipe Ask Pinch wrote (ADR 045). */
  inspired_by?: unknown;
}

/**
 * No tags on purpose, so none are filled in: a treat for a pet has no diets (ADR 044), and neither does the baby food
 * Ask Pinch writes (ADR 045). Baby food has no marker of its own, so this goes by the Ask recipe: ask-recipe saves one
 * for people with tags, filling them when its writer gave none (askPinch.ts, PIN-247), so only baby food and treats are
 * saved without them.
 */
export function tagsLeftOut(recipe: EstimatedRecipe): boolean {
  return Boolean(recipe.treat_for?.length) || recipe.inspired_by != null;
}

/** A total the model wrote instead of an estimate: 0 or 1 kcal for a whole recipe (MIN_ESTIMATED_TOTAL_CALORIES). */
export function isPlaceholderCalories(calories: unknown): boolean {
  return typeof calories === 'number' && calories < MIN_ESTIMATED_TOTAL_CALORIES;
}

/**
 * The fields the recipe lacks, leaving out any the cook set by hand (`locked_fields`). A placeholder calorie
 * count and a time of 0 are missing too: the extraction model writes 0 when it can't work the total out ("amounts
 * are unspecified"), which showed "0 kcal" on 151 Library recipes and 175 Hub cards (Dec 2026).
 */
export function missingEstimates(recipe: EstimatedRecipe, locked: readonly string[] = []): MissingEstimateField[] {
  const missing = ESTIMATE_FIELDS.filter((field) => {
    if (field === 'servings') return false;
    if (field === 'tags') return normalizeRecipeTags(recipe.tags).length === 0 && !tagsLeftOut(recipe);
    const value = recipe[field];
    if (field === 'calories' && isPlaceholderCalories(value)) return true;
    return value == null || value === '' || (typeof value === 'number' && value <= 0);
  }).filter((field) => !locked.includes(field));
  // Calories the cook set by hand are for the servings they kept.
  if (!locked.includes('calories') && servingsLookUnstated(recipe, missing.includes('calories'))) missing.push('servings');
  return missing;
}

/**
 * 1 serving (or none) for a dish of SINGLE_PORTION_MAX_CALORIES or more, or one whose calories are being estimated
 * anyway: the source likely didn't say how many it feeds. The model answers 1 again for a real single portion.
 */
export function servingsLookUnstated(recipe: EstimatedRecipe, caloriesMissing: boolean): boolean {
  if (typeof recipe.servings === 'number' && recipe.servings > 1) return false;
  return caloriesMissing || (typeof recipe.calories === 'number' && recipe.calories >= SINGLE_PORTION_MAX_CALORIES);
}

/** An extraction's placeholder calories (and the 0/0/0 macros that come with them) are no estimate: drop them. */
export function withoutPlaceholderCalories<T extends object>(recipe: T): T {
  if (!isPlaceholderCalories((recipe as { calories?: unknown }).calories)) return recipe;
  return { ...recipe, calories: undefined, protein_g: undefined, carbs_g: undefined, fat_g: undefined } as T;
}

/**
 * A recipe in a language the app isn't in (Turkish, French, Korean…) gets English tags (TAG_LANGUAGE_RULE in
 * recipeExtraction.ts). The import models write them in the recipe's language whatever the rule says: 0 of 20 in
 * English on Turkish, French, German and Korean posts, where the estimates filler wrote English 20 of 20 (30 Dec
 * 2026). So such a recipe's own tags are dropped here, missingEstimates then lists tags, and the filler writes them.
 * The language is read from the text, not the label (resolveRecipeSourceLanguage).
 */
export function withoutOtherLanguageTags<T extends Parameters<typeof resolveRecipeSourceLanguage>[0] & { tags?: string[] | null }>(
  recipe: T,
): T {
  if (!recipe.tags?.length) return recipe;
  const language = resolveRecipeSourceLanguage(recipe);
  return (APP_LANGUAGES as readonly string[]).includes(language) ? recipe : { ...recipe, tags: [] };
}

/** Columns to write. Only fields the model settled with a value; reasoning and macros ride with theirs. */
export interface EstimatePatch {
  /** Only more than 1: an answer of 1 confirms what's stored. */
  servings?: number;
  calories?: number;
  calories_reasoning?: string | null;
  nutrition?: RecipeNutrition | null;
  estimated_time_minutes?: number;
  time_reasoning?: string | null;
  cost_estimate?: CostEstimate;
  effort_level?: EffortLevel;
  tags?: string[];
}

export function estimatePatch(values: EstimateValues): EstimatePatch {
  const patch: EstimatePatch = {};
  if (values.servings !== undefined && values.servings > 1) patch.servings = values.servings;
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
  if (values.tags?.length) patch.tags = values.tags;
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
