import { currentUtcDate, refundDailyAiUsage, reserveDailyAiUsage } from '../_shared/core/dailyAiUsage.ts';
import { handler, HttpError } from '../_shared/core/handler.ts';
import { refundRecipeRemix, reserveRecipeRemix } from '../_shared/core/remixUsage.ts';
import { type LlmUsageSnapshot, RECIPE_REMIX_LIMIT, REMIX_DAILY_LIMIT } from '../_shared/llm/pricing.ts';
import { translateAdaptedRecipe } from '../_shared/recipes/enrich/recipeTranslationsOnSave.ts';
import { remixInstructionIsRelated } from '../_shared/recipes/recipeVariant.ts';
import { REMIX_DEADLINE_MS, type RemixTakePayload, runRemix } from '../_shared/recipes/remixTakes.ts';
import { withGuessesFrom } from '../_shared/recipes/amountGuess.ts';
import { MAX_TRANSFORM_BODY_BYTES, parseTransformRequest } from '../_shared/recipes/transformRequest.ts';
import type { Db, Json } from '../_shared/core/supabaseAdmin.ts';

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

const signIn = new HttpError(401, 'auth_required', 'Sign in to remix recipes.');
const misconfigured = new HttpError(500, 'server_misconfigured', 'Server is not configured.');
const meteringError = new HttpError(500, 'metering_error', 'metering_error');
const remixFailed = new HttpError(500, 'remix_failed', 'Something went wrong adapting the recipe. Please try again.');

/** The answer when the per-recipe remix can't be reserved. */
const remixRefused = {
  identity_required: new HttpError(400, 'recipe_identity_required', 'recipe_identity_required'),
  error: meteringError,
  limited: new HttpError(429, 'recipe_limit', 'recipe_limit', { remix_limit: RECIPE_REMIX_LIMIT }),
};

/**
 * POST { variant, recipe, recipe_id?, original_url?, kitchen_auto_apply?, translate_to?, takes?, stream?, request_id? } -> { status, recipe?, takes?, code?, message? }
 *
 * Adapts a full recipe for a dietary/lifestyle goal (healthier, vegan, etc.).
 * Remix is free for signed-in users and capped at RECIPE_REMIX_LIMIT per recipe.
 *
 * PIN-204: with `takes` (1 to 3) the answer also has `takes`, each a full recipe that passed the rule check, and
 * `recipe` is the first one. Without it the answer is as before, for apps from before Remix 2.0. One remix counts
 * once against the per-recipe and daily limits however many takes it makes. Kitchen auto-apply makes one take.
 *
 * PIN-206: with `stream` (and a `request_id`), each take is kept in `remix_results.partial_takes` as soon as it
 * passes, and the app reads it from there while the others are written. The answer itself is unchanged.
 *
 * PIN-218: with `translate_to` (kitchen auto-apply only), the adapted recipe is translated into that app language after
 * the answer, and the copy the app saves takes it. The translation made after the extraction is of the text before.
 *
 * Failure codes (the app's words for them are in shared/lib/serverErrors.ts): auth_required, server_misconfigured,
 * daily_limit, metering_error, instruction_unrelated, recipe_identity_required, recipe_limit, remix_empty,
 * remix_failed. Bad requests answer { error }.
 */
handler(
  {
    name: 'transform-recipe',
    auth: 'user',
    maxBodyBytes: MAX_TRANSFORM_BODY_BYTES,
    legacyErrorShape: true,
    errors: { authMissing: signIn, authInvalid: signIn, misconfigured },
    input: parseTransformRequest,
  },
  async ({ input, user, admin, log, startedAt }) => {
    const { instruction, variant, title, servings, ingredients, instructions, calories, recipeId, sourceUrl } = input;

    // PIN-204: the same request again (the app never got the answer, and asked once more) gets the kept answer, and
    // doesn't count as another remix.
    const kept = await keptAnswer(admin, user.id, input.requestId);
    if (kept) return kept;
    // PIN-206: with `stream`, each take is kept as it passes, so the app shows the first while the others are written.
    // The writes go one after another, and the whole answer only after the last of them.
    // Ingredients a take kept keep Pinch's guess at their amount (ADR 047). New ones get theirs from the sweep.
    const keepGuesses = (take: RemixTakePayload): RemixTakePayload => ({
      ...take,
      recipe: {
        ...take.recipe,
        ingredients: withGuessesFrom(take.recipe.ingredients, take.recipe.servings, { ingredients, servings }),
      },
    });
    let partialWrites: Promise<void> = Promise.resolve();
    const onTakes = input.stream && input.requestId
      ? (takes: RemixTakePayload[]) => {
        partialWrites = partialWrites.then(() => keepPartialTakes(admin, user.id, input.requestId!, takes.map(keepGuesses)));
      }
      : undefined;
    const keep = async (answer: Record<string, unknown>) => {
      await partialWrites;
      return await keepAnswer(admin, user.id, input.requestId, answer);
    };

    let kitchenAutoApply = input.kitchenAutoApply;
    if (kitchenAutoApply) {
      const { data: kitchenRow } = await admin.from('profiles').select('kitchen').eq('id', user.id).maybeSingle();
      const kitchen = kitchenRow?.kitchen;
      kitchenAutoApply = Boolean(
        kitchen &&
          typeof kitchen === 'object' &&
          !Array.isArray(kitchen) &&
          (kitchen as { autoApplyOnExtract?: unknown }).autoApplyOnExtract === true,
      );
    }

    // Kitchen auto-apply skips the per-recipe limit and users set the flag
    // themselves, so every remix also counts against a daily cap (PIN-54).
    // Not withDailyAiUsage: the refund must come before the per-recipe refund and the usage row, as before.
    const usageDate = currentUtcDate();
    const dailyRemix = await reserveDailyAiUsage(admin, user.id, 'remix', REMIX_DAILY_LIMIT, usageDate);
    if (dailyRemix === 'limited') {
      throw new HttpError(429, 'daily_limit', 'daily_limit', { remix_daily_limit: REMIX_DAILY_LIMIT });
    }
    if (dailyRemix === 'error') throw meteringError;
    const refundDaily = () => refundDailyAiUsage(admin, user.id, 'remix', usageDate);

    if (instruction && !kitchenAutoApply) {
      try {
        const related = await remixInstructionIsRelated(instruction, { title, ingredients });
        if (!related) {
          await refundDaily();
          return new HttpError(400, 'instruction_unrelated', 'instruction_unrelated').toResponse();
        }
      } catch (err) {
        console.error('remix relatedness check failed:', err);
        await refundDaily();
        throw remixFailed;
      }
    }

    const reserved = kitchenAutoApply ? 'ok' : await reserveRecipeRemix(admin, user.id, recipeId, sourceUrl);
    if (reserved !== 'ok') {
      await refundDaily();
      throw remixRefused[reserved];
    }

    const takesWanted = kitchenAutoApply ? 1 : (input.takes ?? 1);
    const metadata = { variant, recipe_id: recipeId, original_url: sourceUrl, kitchen_auto_apply: kitchenAutoApply };
    const refundAll = async () => {
      await refundDaily();
      if (!kitchenAutoApply) await refundRecipeRemix(admin, user.id, recipeId, sourceUrl);
    };

    let runUsages: LlmUsageSnapshot[] = [];
    try {
      const run = await runRemix(
        { variant, instruction, title, servings, ingredients, instructions, calories },
        { takes: takesWanted, deadline: startedAt + REMIX_DEADLINE_MS, onTakes: kitchenAutoApply ? undefined : onTakes },
      );
      runUsages = run.usages;
      // Every take call threw: answer as a failed call always has (remix_failed, below).
      if (run.error) throw run.error;
      const runMetadata = { ...metadata, ...run.stats, ...run.applianceMetadata };

      // No take passed the rule check, or the model returned an empty recipe. The app writes the answer over the
      // recipe, so that is refused like an empty one always was (PIN-186).
      if (run.takes.length === 0) {
        await refundAll();
        await log.usage({
          action: 'remix',
          status: 'failed',
          usages: run.usages,
          tokensCharged: 0,
          metadata: runMetadata,
          errorMessage: `No take passed: ${run.stats.drop_reasons.join(', ')}; rules ${run.stats.rule_codes.join(', ') || 'none'}`,
        });
        // A 200 with a failed body, as the app has always received it.
        return await keep({
          status: 'failed',
          code: 'remix_empty',
          message: "Couldn't adapt this recipe. Try a different option.",
        });
      }

      await log.usage({
        action: 'remix',
        status: 'ok',
        usages: run.usages,
        tokensCharged: 0,
        metadata: runMetadata,
      });
      const takes = run.takes.map(keepGuesses);
      const first = takes[0].recipe;
      if (kitchenAutoApply && input.translateTo) {
        // The app keeps the title and takes the adapted ingredients and steps, so this is the text it saves.
        const translating = translateAdaptedRecipe(
          admin,
          { title, ingredients: first.ingredients, instructions: first.instructions, source_language: input.sourceLanguage },
          { userId: user.id, appLanguage: input.translateTo },
          startedAt,
        );
        if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(translating);
      }
      if (input.takes === null) {
        return await keep({ status: 'ok', recipe: first, variant: variant ?? 'custom', tokens_charged: 0 });
      }
      return await keep({ status: 'ok', variant: variant ?? 'custom', recipe: first, takes, tokens_charged: 0 });
    } catch (err) {
      console.error('transform-recipe error:', err);
      await refundAll();
      await log.usage({
        action: 'remix',
        status: 'error',
        usages: runUsages,
        tokensCharged: 0,
        errorMessage: err instanceof Error ? err.message.slice(0, 500) : String(err),
        metadata,
      });
      throw remixFailed;
    }
  },
);

/** The answer kept under this request id for this user, or null (PIN-204). A failed read is treated as none. */
async function keptAnswer(
  admin: Db,
  userId: string,
  requestId: string | null,
): Promise<Record<string, unknown> | null> {
  if (!requestId) return null;
  const { data, error } = await admin
    .from('remix_results')
    .select('response')
    .eq('request_id', requestId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) console.error('[transform-recipe] reading a kept answer failed', error.message);
  const response = data?.response;
  return response && typeof response === 'object' && !Array.isArray(response) ? (response as Record<string, unknown>) : null;
}

/**
 * Keeps the takes ready so far under the app's request id (PIN-206), for the app to show while the rest are written.
 * Best effort: a failure is logged, and the app still gets every take with the whole answer.
 */
async function keepPartialTakes(admin: Db, userId: string, requestId: string, takes: RemixTakePayload[]): Promise<void> {
  const { error } = await admin
    .from('remix_results')
    .upsert({ request_id: requestId, user_id: userId, partial_takes: takes as unknown as Json }, { onConflict: 'request_id' });
  if (error) console.error('[transform-recipe] keeping the takes so far failed', error.message);
}

/**
 * Keeps the answer for a day under the app's request id, then returns it. Keeping it is best effort: a failure is
 * logged and the answer still goes out. Old rows are cleared on the way.
 */
async function keepAnswer(
  admin: Db,
  userId: string,
  requestId: string | null,
  answer: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (!requestId) return answer;
  // Not ignoreDuplicates: a streamed remix already has its row, without `response` (PIN-206).
  const { error } = await admin
    .from('remix_results')
    .upsert({ request_id: requestId, user_id: userId, response: answer as Json }, { onConflict: 'request_id' });
  if (error) console.error('[transform-recipe] keeping the answer failed', error.message);
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { error: pruneError } = await admin.from('remix_results').delete().lt('created_at', dayAgo);
  if (pruneError) console.error('[transform-recipe] clearing old answers failed', pruneError.message);
  return answer;
}
