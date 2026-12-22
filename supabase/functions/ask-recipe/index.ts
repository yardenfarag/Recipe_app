import { jsonResponse } from '../_shared/core/cors.ts';
import { reserveDailyAiUsage } from '../_shared/core/dailyAiUsage.ts';
import { handler } from '../_shared/core/handler.ts';
import {
  canStartExtract,
  CREDIT_REPLAY_WINDOW_MS,
  finalizeSignedInExtract,
  quotaFields,
  requestHasCredit,
  reserveSignedInExtract,
} from '../_shared/core/quotas.ts';
import { compensateSignedIn } from '../_shared/extraction/inventCredit.ts';
import { ASK_READ_DAILY_LIMIT } from '../_shared/llm/pricing.ts';
import { loadAskKitchen } from '../_shared/recipes/askKitchen.ts';
import { runAsk } from '../_shared/recipes/askPinch.ts';
import { readAsk } from '../_shared/recipes/askRead.ts';
import { askAccess, parseAskRequest } from '../_shared/recipes/askRequest.ts';
import { findAskRecipe, giveAskRecipe, keepAskRecipe } from '../_shared/recipes/askReuse.ts';
import { searchRecipes } from '../_shared/recipes/askSearch.ts';
import { writeAskRecipe } from '../_shared/recipes/askWrite.ts';
import { estimateMissing } from '../_shared/recipes/enrich/missingEstimates.ts';
import { appliancesForRecipe } from '../_shared/recipes/enrich/recipeAppliances.ts';
import { estimateRecipeFields } from '../_shared/recipes/recipeEstimates.ts';
import { drawRecipeImage } from '../_shared/recipes/recipeImage.ts';

/**
 * POST { ask, request_id, language?, clarification?: { answers, skipped } } → Ask Pinch (PIN-65, ADR 045).
 *
 * Answers like invent-recipe, so the apps' preview and save path takes it as is:
 *   { status: 'full' | 'partial', recipe, tokens_charged: 1, …quota }      a recipe, 1 credit
 *   { status: 'needs_clarification', questions }                           questions first, free
 *   { status: 'failed', code: 'ask_refused' | 'ask_is_import' | 'no_recipe' | 'daily_limit' | … }   free
 *
 * Off for everyone but admins until the ASK_PINCH_ACCESS secret is `everyone` (`off` turns it off for admins too), so
 * merging deploys it dark. The steps and every rule are in _shared/recipes/askPinch.ts.
 */
handler(
  { name: 'ask-recipe', auth: 'user', maxBodyBytes: 8_000, input: parseAskRequest },
  async ({ input, user, admin, log }) => {
    const access = askAccess(Deno.env.get('ASK_PINCH_ACCESS'));
    if (access !== 'everyone') {
      const { data } = await admin.from('profiles').select('is_admin').eq('id', user.id).maybeSingle();
      const isAdmin = (data as { is_admin?: unknown } | null)?.is_admin === true;
      if (access === 'off' || !isAdmin) {
        return jsonResponse({ status: 'failed', platform: 'unknown', code: 'not_enabled', message: 'Ask Pinch is not on yet.' }, 404);
      }
    }

    // The credit pays for this ask only; a reused request id can't buy another.
    const credit = { scope: `ask|${input.ask}`, replayWindowMs: CREDIT_REPLAY_WINDOW_MS };
    const outcome = await runAsk(input, {
      dailyRead: () => reserveDailyAiUsage(admin, user.id, 'ask_read', ASK_READ_DAILY_LIMIT),
      kitchen: () => loadAskKitchen(admin, user.id),
      read: (request, kitchen) =>
        readAsk({
          ask: request.ask,
          language: request.language,
          answers: request.clarification?.answers ?? [],
          skipped: request.clarification?.skipped ?? false,
          kitchen,
        }),
      canStart: async () => {
        const start = await canStartExtract(admin, user.id);
        // The last credit may already be on this ask: its answer got lost, and the cook tries again.
        if (!start.ok && start.code === 'insufficient_credits' && await requestHasCredit(admin, user.id, input.requestId, credit)) {
          return { ok: true, snapshot: start.snapshot };
        }
        return start;
      },
      reserve: async () => {
        const reserved = await reserveSignedInExtract(admin, user.id, input.requestId, credit);
        return reserved.ok
          ? { ok: true as const, reservation: reserved.reservation }
          : { ok: false as const, code: reserved.code, snapshot: reserved.snapshot };
      },
      finalize: (reservation) => finalizeSignedInExtract(admin, user.id, reservation.reservationId),
      refund: (reservation, reason, afterFinalizeFailure) => compensateSignedIn(admin, user.id, reservation, reason, afterFinalizeFailure),
      snapshot: async () => (await canStartExtract(admin, user.id)).snapshot,
      reuse: {
        find: (key, again) => findAskRecipe(admin, user.id, key, again),
        give: (id) => giveAskRecipe(admin, user.id, id),
        keep: (key, recipe) => keepAskRecipe(admin, user.id, key, recipe),
      },
      search: searchRecipes,
      write: writeAskRecipe,
      // ADR 017: never throws; a failure saves as "not analysed" (null).
      appliances: (recipe, usages, timeoutMs) => appliancesForRecipe(recipe, usages, { timeoutMs }),
      draw: async (recipe, timeoutMs) => {
        const drawn = await drawRecipeImage(admin, recipe, { timeoutMs });
        return drawn.ok ? { url: drawn.url, usage: drawn.usage } : { url: null, usage: drawn.usage, error: drawn.error };
      },
      // The estimates filler's own call, for tags only.
      tags: async (recipe, timeoutMs) => {
        const { patch, usage } = await estimateMissing(recipe, ['tags'], estimateRecipeFields, timeoutMs);
        return { tags: patch.tags ?? [], usage };
      },
      now: Date.now,
    });

    await log.usage({
      action: 'ask',
      platform: 'unknown',
      status: outcome.log.status,
      extractionSource: outcome.log.tokensCharged ? 'invented' : null,
      usages: outcome.log.usages,
      tokensCharged: outcome.log.tokensCharged,
      metadata: outcome.log.metadata,
      errorMessage: outcome.log.errorMessage ?? null,
    });
    const quota = outcome.snapshot !== undefined ? quotaFields(outcome.snapshot) : {};
    return jsonResponse({ ...outcome.body, ...quota }, outcome.httpStatus);
  },
);
