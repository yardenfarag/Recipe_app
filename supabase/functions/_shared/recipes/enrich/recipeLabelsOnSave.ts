/**
 * Library recipes get their labels when they are saved: the diets they fit (PIN-77), so the meal plan can leave out a
 * recipe that doesn't fit a strict diet, and the course they belong to (PIN-224), for the event menu. No scheduled
 * job: each way a recipe is made labels it.
 *
 * - An extraction checks both in the background, after answering the app: the Hub card's checks when a card is
 *   published (no extra model call), a card's earlier answer when it already exists, or checks of its own when no
 *   card is made (the cook doesn't share to the Hub, a photo, a page Pinch doesn't publish). The answers go to
 *   `remember_recipe_labels`, and the cook's copy takes them when it is saved, or straight away if it already was.
 * - A recipe written or edited through save-recipe-edit is checked after the save for whichever label is empty
 *   (new, or its ingredients changed).
 * - A recipe saved from the Hub takes its card's labels in the database (the recipes insert trigger).
 *
 * A treat for a dog or a cat (PIN-243) has neither: `treat_for` says so, from the Hub's check when there was one, and
 * otherwise from the courses check.
 *
 * Diets and courses are two model calls, side by side. One failing or running late never holds back the other.
 */
import type { Db } from '../../core/supabaseAdmin.ts';
import { logUsageEvent } from '../../core/usageLog.ts';
import type { LlmUsageSnapshot } from '../../llm/pricing.ts';
import type { PetKey } from '../petTreats.ts';
import { fillRecipeCardCourses, fillRecipeCardDiets, type HubPublishDecision } from '../recipeCards.ts';
import { type CoursesRecipeInput, deriveRecipeCourses } from './recipeCourses.ts';
import { deriveRecipeDiets, type DietsRecipeInput } from './recipeDiets.ts';

export type LabelKind = 'diets' | 'courses';

/** A check's answer. `treatFor` is set when the courses check found a treat for a pet. */
export type FoundLabel = { label: string[]; treatFor?: PetKey[] | null };

export type LabelOnSaveDeps = {
  /** The Hub card's check, stored on the card; returns the label. */
  fillCard: (cardId: string) => Promise<string[] | null>;
  /** A card's label as stored, only when its ingredients are the ones extracted (an existing card checked before). */
  readCard: (cardId: string) => Promise<string[] | null>;
  /** A check of the recipe alone, logged. */
  checkRecipe: () => Promise<FoundLabel | null>;
};

/**
 * One label of an extracted recipe, from the Hub decision. Null when unknown (a failed check, a guest, a recipe not
 * worth a check of its own).
 *
 * `ownCheck` says whether the recipe is worth a model call of its own when no card answers: a full extraction with a
 * real ingredient list. A partial one goes to the editor, whose save checks it (save-recipe-edit).
 */
export async function labelAfterExtract(
  kind: LabelKind,
  decision: HubPublishDecision,
  userId: string | null,
  deps: LabelOnSaveDeps,
  ownCheck: boolean,
): Promise<FoundLabel | null> {
  const ofCard = (label: string[] | null): FoundLabel | null => (label ? { label } : null);
  if (decision.status !== 'skipped') {
    // The card's own check ran on this recipe, so its answer fits; a failed one isn't tried twice.
    if (kind === 'diets' ? decision.needsDiets : decision.needsCourses) {
      return ofCard(await deps.fillCard(decision.cardId));
    }
    // An older card of the same page can have other ingredients (the page changed, a different extraction).
    const stored = await deps.readCard(decision.cardId);
    if (stored) return ofCard(stored);
  }
  // Guests save on the device: nothing to label, so no model call.
  if (!userId || !ownCheck) return null;
  return await deps.checkRecipe();
}

/** Whether an extraction is worth a check of its own: full, with at least two named ingredients. */
export function worthOwnCheck(full: boolean, recipe: DietsRecipeInput): boolean {
  return full && ingredientNames(recipe.ingredients).filter(Boolean).length >= 2;
}

/** Lower-case, trimmed ingredient names in order: what the database compares (recipe_ingredient_key). */
function ingredientNames(ingredients: unknown): string[] {
  if (!Array.isArray(ingredients)) return [];
  return ingredients.map((item) =>
    item && typeof item === 'object' && typeof (item as { name?: unknown }).name === 'string'
      ? (item as { name: string }).name.trim().toLowerCase()
      : ''
  );
}

/** Same names in the same order, ignoring unnamed lines. */
export function sameIngredientNames(a: unknown, b: unknown): boolean {
  const left = ingredientNames(a).filter(Boolean);
  const right = ingredientNames(b).filter(Boolean);
  return left.length > 0 && left.length === right.length && left.every((name, i) => name === right[i]);
}

/** Keeps the answer for the cook's save, and labels the copy if it was saved already. Never throws. */
async function rememberRecipeLabel(
  admin: Db,
  userId: string,
  ingredients: unknown,
  kind: LabelKind,
  { label, treatFor }: FoundLabel,
): Promise<void> {
  const { error } = await admin.rpc('remember_recipe_labels', {
    p_user_id: userId,
    p_ingredients: ingredients as never,
    ...(kind === 'diets' ? { p_diets: label } : { p_courses: label, ...(treatFor ? { p_treat_for: treatFor } : {}) }),
  });
  if (error) console.error(`[recipe-labels] remember ${kind} failed`, error);
}

/** One check of a recipe alone, logged to its cook. Null when it failed. */
async function checkRecipe(
  admin: Db,
  kind: LabelKind,
  recipe: CoursesRecipeInput,
  userId: string | null,
  metadata: Record<string, unknown>,
): Promise<FoundLabel | null> {
  const started = Date.now();
  let label: string[] | null;
  let treatFor: PetKey[] | null = null;
  let usages: LlmUsageSnapshot[];
  let failure: string | undefined;
  if (kind === 'diets') ({ diets: label, usages, error: failure } = await deriveRecipeDiets(recipe));
  else ({ courses: label, treatFor, usages, error: failure } = await deriveRecipeCourses(recipe));
  if (usages.length > 0) {
    await logUsageEvent(admin, {
      userId,
      action: kind === 'diets' ? 'recipe_diets' : 'recipe_courses',
      status: label === null ? 'failed' : 'ok',
      usages,
      tokensCharged: 0,
      durationMs: Date.now() - started,
      errorMessage: failure ?? null,
      metadata: { ...metadata, [kind]: label, ...(treatFor ? { treat_for: treatFor } : {}) },
    });
  }
  return label && { label, treatFor };
}

/** extract-recipe's step after the Hub decision: find the labels, and hand them to the cook's copy. Never throws. */
export async function labelExtractedRecipe(
  admin: Db,
  decision: HubPublishDecision,
  recipe: CoursesRecipeInput,
  userId: string | null,
  full: boolean,
): Promise<void> {
  const { treatFor } = decision;
  if (treatFor) return await labelExtractedTreat(admin, decision, recipe, userId, treatFor);
  const labelOne = async (kind: LabelKind) => {
    try {
      const found = await labelAfterExtract(kind, decision, userId, {
        fillCard: (cardId) =>
          kind === 'diets'
            ? fillRecipeCardDiets(admin, cardId, recipe, userId)
            : fillRecipeCardCourses(admin, cardId, recipe, userId),
        readCard: async (cardId) => {
          const { data } = await admin
            .from('recipe_cards')
            .select('diets, courses, ingredients')
            .eq('id', cardId)
            .maybeSingle();
          return data && sameIngredientNames(data.ingredients, recipe.ingredients) ? data[kind] : null;
        },
        checkRecipe: () => checkRecipe(admin, kind, recipe, userId, { source: 'extract' }),
      }, worthOwnCheck(full, recipe));
      if (userId && found) await rememberRecipeLabel(admin, userId, recipe.ingredients, kind, found);
    } catch (error) {
      console.error(`[recipe-labels] extract ${kind} failed`, error);
    }
  };
  await Promise.all([labelOne('diets'), labelOne('courses')]);
}

/** The Hub's check found a treat for a pet: the cook's copy gets that label, and the card is only checked for its foods. */
async function labelExtractedTreat(
  admin: Db,
  decision: HubPublishDecision,
  recipe: CoursesRecipeInput,
  userId: string | null,
  treatFor: PetKey[],
): Promise<void> {
  try {
    await Promise.all([
      userId ? rememberRecipeLabel(admin, userId, recipe.ingredients, 'courses', { label: [], treatFor }) : null,
      decision.status !== 'skipped' && decision.needsDiets ? fillRecipeCardDiets(admin, decision.cardId, recipe, userId) : null,
    ]);
  } catch (error) {
    console.error('[recipe-labels] extract treat failed', error);
  }
}

/** A stored recipe as far as labelling needs it. */
export type SavedRecipeForLabels = CoursesRecipeInput & { diets?: unknown; courses?: unknown };

/** The labels a saved recipe still needs: new, never checked, or cleared because its ingredients changed. */
export function missingLabels(recipe: SavedRecipeForLabels): LabelKind[] {
  return (['diets', 'courses'] as const).filter((kind) => recipe[kind] == null);
}

/**
 * After a save: checks whichever label is empty. Writes only while it is still empty, so a later edit's own check
 * isn't overwritten. Never throws.
 */
export async function labelSavedRecipe(
  admin: Db,
  userId: string,
  recipeId: string,
  recipe: SavedRecipeForLabels,
): Promise<void> {
  await Promise.all(missingLabels(recipe).map(async (kind) => {
    try {
      const found = await checkRecipe(admin, kind, recipe, userId, { source: 'edit', recipe_id: recipeId });
      if (!found) return;
      const { label, treatFor } = found;
      const { error } = await admin
        .from('recipes')
        .update(kind === 'diets' ? { diets: label } : { courses: label, ...(treatFor ? { treat_for: treatFor } : {}) })
        .eq('id', recipeId)
        .eq('user_id', userId)
        .is(kind, null);
      if (error) console.error(`[recipe-labels] save ${kind} failed`, error);
    } catch (error) {
      console.error(`[recipe-labels] edit ${kind} failed`, error);
    }
  }));
}
