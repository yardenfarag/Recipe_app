/**
 * invent-recipe's food gate, and its clarifying questions for a photo (ADR 035). Moved here unchanged from
 * invent-recipe/index.ts (PIN-34). Runs before any credit is held.
 */
import { jsonResponse } from '../core/cors.ts';
import type { Db } from '../core/supabaseAdmin.ts';
import { logUsageEvent } from '../core/usageLog.ts';
import {
  buildContentGateInput,
  type ContentKind,
  type DishClarification,
  gateRejectionReason,
  inventGateLogStatus,
  inventKindAfterGate,
  type KitchenPlace,
  planInventGate,
  retriesPlainGateOnError,
  runContentGate,
  secondOpinionMetadata,
  shouldAskClarifyingQuestions,
  shouldSkipThinSocialGate,
} from './contentGate.ts';
import type { JobStatus } from './inventCredit.ts';
import { type Platform, youTubeThumbnail } from './platform.ts';
import type { PlatformMeta } from './platformMeta.ts';

/**
 * Runs the gate when the plan says so. Answers with the response that ends the invent (a limit, an error, not food,
 * or the questions to ask), else with the dish guess to go on with.
 */
export async function runInventGate(opts: {
  admin: Db;
  userId: string | null;
  guestInstallId: string | null;
  platform: Platform;
  url: string;
  imageBase64: string | null;
  imageMime: string;
  contentId: string | null;
  meta: PlatformMeta | null;
  language: string;
  alreadyGated: boolean;
  canClarify: boolean;
  questionsDone: boolean;
  /** The first call's guess, echoed by the app on the second call of a clarified photo. */
  echoedDishGuess: string;
  started: number;
  /** Keeps the uploaded photo (once). */
  keepPhoto: () => unknown;
}): Promise<Response | { dishGuess: string }> {
  const {
    admin,
    userId,
    guestInstallId,
    platform,
    url,
    imageBase64,
    imageMime,
    contentId,
    meta,
    language,
    alreadyGated,
    canClarify,
    questionsDone,
    echoedDishGuess,
    started,
    keepPhoto,
  } = opts;

  const gatePlan = planInventGate({
    platform,
    alreadyGated,
    thinSocialPost: shouldSkipThinSocialGate({
      platform,
      imageBase64,
      contentId,
      meta,
    }),
    canClarify,
    questionsDone,
  });

  let gateKind: ContentKind = alreadyGated ? 'plated_dish' : 'mixed';
  // The second call of a clarified photo skips the gate, so the app echoes the first call's guess.
  let dishGuess = echoedDishGuess;
  let clarification: DishClarification | undefined;
  let kitchenPlace: KitchenPlace | undefined;
  let notEaten = false;

  if (gatePlan.runGate) {
    const gateInput = buildContentGateInput({
      imageBase64,
      mimeType: imageMime,
      platform,
      contentId,
      meta,
      youtubeThumbnailUrl: contentId ? youTubeThumbnail(contentId) : null,
    });
    let clarifyRan = gatePlan.clarify;
    // A cook's own photo may be of their fridge: then the app offers the pantry scan instead. A re-check only to ask
    // can't turn a photo away, so it doesn't look.
    const spotKitchen = platform === 'photo' && !gatePlan.onlyToAsk;
    let gate = await runContentGate({
      admin,
      userId,
      guestInstallId,
      input: gateInput,
      options: { spotKitchen, ...(clarifyRan ? { clarify: { language } } : {}) },
    });
    // The clarify check is bigger and slower than the plain one. If it fails, run the plain food
    // check instead of failing a photo that would have been guessed before (PIN-64).
    if (gate.status === 'error' && retriesPlainGateOnError(gatePlan)) {
      await logUsageEvent(admin, {
        userId,
        guestInstallId: userId ? null : guestInstallId,
        action: 'content_gate',
        platform,
        status: 'error',
        tokensCharged: 0,
        durationMs: Date.now() - started,
        errorMessage: gate.error.slice(0, 500),
        metadata: { job: 'invent', clarify: true, asked: false, clarify_fallback: true },
      });
      clarifyRan = false;
      gate = await runContentGate({ admin, userId, guestInstallId, input: gateInput, options: { spotKitchen } });
    }
    if (gate.status !== 'ok') keepPhoto();

    // D7: on the Extract → "Guess instead?" path the food check already passed and this run is
    // only to ask. If it is unavailable, guess as before instead of failing.
    if (gate.status !== 'ok' && gatePlan.onlyToAsk) {
      await logUsageEvent(admin, {
        userId,
        guestInstallId: userId ? null : guestInstallId,
        action: 'content_gate',
        platform,
        status: gate.status === 'limited' ? 'daily_limit' : 'error',
        tokensCharged: 0,
        durationMs: Date.now() - started,
        errorMessage: gate.status === 'error' ? gate.error.slice(0, 500) : undefined,
        metadata: { job: 'invent', clarify: true, asked: false },
      });
    } else if (gate.status === 'limited') {
      await logUsageEvent(admin, {
        userId,
        guestInstallId: userId ? null : guestInstallId,
        action: 'content_gate',
        platform,
        status: 'daily_limit',
        tokensCharged: 0,
        durationMs: Date.now() - started,
      });
      return jsonResponse(
        {
          status: 'failed' as JobStatus,
          platform,
          code: 'daily_limit',
          message: 'daily_limit',
        },
        429,
      );
    } else if (gate.status === 'error') {
      await logUsageEvent(admin, {
        userId,
        guestInstallId: userId ? null : guestInstallId,
        action: 'content_gate',
        platform,
        status: 'error',
        tokensCharged: 0,
        durationMs: Date.now() - started,
        errorMessage: gate.error.slice(0, 500),
      });
      return jsonResponse(
        {
          status: 'failed' as JobStatus,
          platform,
          code: 'gate_unavailable',
          message: 'Could not check if this is food. Please try again.',
        },
        503,
      );
    } else {
      gateKind = inventKindAfterGate(gatePlan, gate.kind);
      dishGuess = gate.dishGuess || dishGuess;
      clarification = gate.clarification;
      kitchenPlace = gate.kitchenPlace;
      notEaten = gate.notEaten === true;
      const ask = shouldAskClarifyingQuestions(clarification);
      if (!ask) keepPhoto();

      await logUsageEvent(admin, {
        userId,
        guestInstallId: userId ? null : guestInstallId,
        action: 'content_gate',
        platform,
        status: inventGateLogStatus(gatePlan, gate.kind),
        usages: gate.usages,
        tokensCharged: 0,
        durationMs: Date.now() - started,
        errorMessage: inventGateLogStatus(gatePlan, gate.kind) === 'rejected'
          ? gateRejectionReason(platform, url, gate.secondOpinion, kitchenPlace, notEaten)
          : null,
        metadata: {
          kind: gate.kind,
          dish_guess: gate.dishGuess,
          job: 'invent',
          ...(kitchenPlace ? { kitchen_place: kitchenPlace } : {}),
          ...(notEaten ? { not_eaten: true } : {}),
          ...secondOpinionMetadata(gate.secondOpinion),
          ...(clarifyRan
            ? {
              clarify: true,
              confidence: clarification?.confidence ?? null,
              candidates: clarification?.candidates ?? [],
              asked: ask,
              question_count: ask ? clarification?.questions.length ?? 0 : 0,
            }
            : {}),
        },
      });
    }
  }

  if (gateKind === 'unrelated') {
    return jsonResponse({
      status: 'failed' as JobStatus,
      platform,
      code: 'not_food',
      ...(kitchenPlace ? { kitchen_place: kitchenPlace } : {}),
      ...(notEaten ? { not_eaten: true } : {}),
      message: imageBase64
        ? 'We can only invent recipes from food, drinks, or recipe photos.'
        : "That doesn't look like food or a recipe.",
      tokens_charged: 0,
    });
  }

  // PIN-64: ask before any credit is held, so asking is free and walking away costs nothing.
  if (clarification && shouldAskClarifyingQuestions(clarification)) {
    return jsonResponse({
      status: 'needs_clarification' as JobStatus,
      platform,
      dish_guess: dishGuess,
      questions: clarification.questions,
      tokens_charged: 0,
    });
  }

  return { dishGuess };
}
