import { currentUtcDate, refundDailyAiUsage, reserveDailyAiUsage } from '../_shared/core/dailyAiUsage.ts';
import { handler, HttpError } from '../_shared/core/handler.ts';
import { refundRecipeRemix, reserveRecipeRemix } from '../_shared/core/remixUsage.ts';
import { type LlmUsageSnapshot, RECIPE_REMIX_LIMIT, REMIX_DAILY_LIMIT } from '../_shared/llm/pricing.ts';
import { remixInstructionIsRelated } from '../_shared/recipes/recipeVariant.ts';
import { REMIX_DEADLINE_MS, runRemix } from '../_shared/recipes/remixTakes.ts';
import { MAX_TRANSFORM_BODY_BYTES, parseTransformRequest } from '../_shared/recipes/transformRequest.ts';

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
 * POST { variant, recipe, recipe_id?, original_url?, takes? } -> { status, recipe?, takes?, code?, message? }
 *
 * Adapts a full recipe for a dietary/lifestyle goal (healthier, vegan, etc.).
 * Remix is free for signed-in users and capped at RECIPE_REMIX_LIMIT per recipe.
 *
 * PIN-204: with `takes` (1 to 3) the answer also has `takes`, each a full recipe that passed the rule check, and
 * `recipe` is the first one. Without it the answer is as before, for apps from before Remix 2.0. One remix counts
 * once against the per-recipe and daily limits however many takes it makes. Kitchen auto-apply makes one take.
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
        { takes: takesWanted, deadline: startedAt + REMIX_DEADLINE_MS },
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
        return { status: 'failed', code: 'remix_empty', message: "Couldn't adapt this recipe. Try a different option." };
      }

      await log.usage({
        action: 'remix',
        status: 'ok',
        usages: run.usages,
        tokensCharged: 0,
        metadata: runMetadata,
      });
      const first = run.takes[0].recipe;
      if (input.takes === null) {
        return { status: 'ok', recipe: first, variant: variant ?? 'custom', tokens_charged: 0 };
      }
      return { status: 'ok', variant: variant ?? 'custom', recipe: first, takes: run.takes, tokens_charged: 0 };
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
