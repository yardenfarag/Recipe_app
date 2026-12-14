/**
 * The notes a recipe carries when something in it looks wrong (PIN-231), from the import to the recipe page:
 *
 * - extract-recipe starts the check next to its last steps and never waits for it. Finished in time, the notes go out
 *   with the recipe and the app saves them with it. Finished later, `rememberRecipeNotes` puts them on the Hub card
 *   and on the cook's copy, or keeps them for a save to come (migration 20261215080000_recipe_check_notes).
 * - A failed check leaves the recipe unchecked: no notes, and the import is as it was.
 */
import { type Db, toJson } from '../../core/supabaseAdmin.ts';
import { logUsageEvent } from '../../core/usageLog.ts';
import type { LlmUsageSnapshot } from '../../llm/pricing.ts';
import { type CheckNote, checkRecipeMakesSense, type CheckResult, type CheckSource } from './recipeCheck.ts';

/** A note as stored and as the apps read it (shared/lib/recipeNotes.ts). */
export type RecipeNote = Pick<CheckNote, 'kind' | 'message' | 'translations'>;

export type FoundNotes = { notes: RecipeNote[] | null; usages: LlmUsageSnapshot[]; error?: string; durationMs: number };

/** Checks a recipe. Never throws. */
export async function findRecipeNotes(
  recipe: CheckSource,
  check: (recipe: CheckSource) => Promise<CheckResult> = (source) => checkRecipeMakesSense(source, { timeoutMs: 25_000 }),
): Promise<FoundNotes> {
  const started = Date.now();
  const { notes, usages, error } = await check(recipe);
  return {
    notes: notes && notes.map(({ kind, message, translations }) => ({ kind, message, translations })),
    usages,
    error,
    durationMs: Date.now() - started,
  };
}

/** A check that runs alongside the import: what it found so far, and the whole of it for the background. */
export type RunningCheck = { found: () => RecipeNote[] | null; done: Promise<FoundNotes> };

export function startRecipeCheck(recipe: CheckSource, find = findRecipeNotes): RunningCheck {
  let notes: RecipeNote[] | null = null;
  const done = find(recipe).then((result) => {
    notes = result.notes;
    return result;
  });
  return { found: () => notes, done };
}

/** Puts notes where the recipe is kept. Never throws. */
async function rememberRecipeNotes(
  admin: Db,
  recipe: CheckSource,
  notes: RecipeNote[],
  where: { p_user_id: string } | { p_card_id: string },
): Promise<void> {
  try {
    const { error } = await admin.rpc('remember_recipe_check', {
      p_ingredients: toJson(recipe.ingredients),
      p_instructions: toJson(recipe.instructions),
      p_notes: toJson(notes),
      ...where,
    });
    if (error) console.error('[recipe-notes] remember failed', error);
  } catch (error) {
    console.error('[recipe-notes] remember failed', error);
  }
}

/**
 * extract-recipe's step after its answer went out: waits for the check, logs it, and puts the notes on the cook's copy
 * and, once `cardId` is known, on the Hub card. Never throws.
 *
 * `inTime`: the notes went out with the recipe.
 */
export async function keepRecipeNotes(
  admin: Db,
  running: RunningCheck,
  recipe: CheckSource,
  options: { userId: string | null; guestInstallId?: string | null; cardId: Promise<string | null>; inTime: boolean },
): Promise<void> {
  const { notes, usages, error, durationMs } = await running.done;
  const { userId } = options;
  const forCook = async () => {
    if (userId && notes) await rememberRecipeNotes(admin, recipe, notes, { p_user_id: userId });
  };
  const forHub = async () => {
    const cardId = notes && (await options.cardId);
    if (cardId) await rememberRecipeNotes(admin, recipe, notes, { p_card_id: cardId });
  };
  const log = async () => {
    if (usages.length === 0 && !error) return;
    await logUsageEvent(admin, {
      userId,
      guestInstallId: userId ? null : options.guestInstallId,
      action: 'recipe_check',
      status: notes === null ? 'failed' : notes.length > 0 ? 'noted' : 'ok',
      usages,
      tokensCharged: 0,
      durationMs,
      errorMessage: error ?? null,
      metadata: {
        title: recipe.title,
        in_time: options.inTime,
        ...(notes?.length ? { notes: notes.map(({ kind, message }) => ({ kind, message })) } : {}),
      },
    });
  };
  await Promise.all([forCook(), forHub(), log()]);
}
