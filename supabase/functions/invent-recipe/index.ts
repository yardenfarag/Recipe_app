import { serve } from '../_shared/core/observe.ts';
import { normalizeStoredCalories } from '../_shared/recipes/calories.ts';
import { normalizeStoredNutrition } from '../_shared/recipes/nutrition.ts';
import { classifyLlmRecipe } from '../_shared/extraction/classifyRecipe.ts';
import {
  buildContentGateInput,
  type DishClarification,
  inventGateLogStatus,
  inventKindAfterGate,
  mayAskClarifyingQuestions,
  planInventGate,
  retriesPlainGateOnError,
  runContentGate,
  shouldAskClarifyingQuestions,
  shouldSkipThinSocialGate,
  thumbnailRefererForPlatform,
} from '../_shared/extraction/contentGate.ts';
import {
  type ClarificationReply,
  sanitizeClarificationReply,
  sanitizeDishGuess,
} from '../_shared/extraction/clarifyingQuestions.ts';
import { corsHeaders, jsonResponse } from '../_shared/core/cors.ts';
import { FetchError } from '../_shared/core/errors.ts';
import { inventRecipeFromImage, inventRecipeWithLadder } from '../_shared/recipes/inventRecipe.ts';
import { inventsFromPostPicture } from '../_shared/recipes/inventSource.ts';
import { fetchFacebookMeta, resolveFacebookShareLink } from '../_shared/extraction/sources/facebook.ts';
import { fetchPinterestMeta, resolvePinterestShortLink } from '../_shared/extraction/sources/pinterest.ts';
import { fetchInstagramMeta } from '../_shared/extraction/sources/instagram.ts';
import {
  canonicalFacebookUrl,
  canonicalPinterestUrl,
  canonicalInstagramUrl,
  canonicalTikTokUrl,
  canonicalYouTubeWatchUrl,
  detectPlatform,
  LIVE_PLATFORMS,
  type Platform,
  youTubeThumbnail,
} from '../_shared/extraction/platform.ts';
import type { PlatformMeta } from '../_shared/extraction/platformMeta.ts';
import { keepUploadedPhoto, persistSocialThumbnail, fetchImageAsBase64 } from '../_shared/extraction/persistThumbnail.ts';
import { estimateScrapeCredits, GUEST_EXTRACT_LIMIT } from '../_shared/llm/pricing.ts';
import {
  canStartExtract,
  CREDIT_REPLAY_WINDOW_MS,
  finalizeSignedInExtract,
  finalizeGuestExtraction,
  getGuestExtractCount,
  guestRemainingFromCount,
  quotaFields,
  type QuotaSnapshot,
  type CreditReservation,
  type GuestExtractionReservation,
  markGuestExtractionCompensationPending,
  markSignedInExtractCompensationPending,
  refundGuestExtraction,
  refundSignedInExtract,
  refundSignedInExtractAfterFinalizeFailure,
  reserveGuestExtraction,
  reserveSignedInExtract,
} from '../_shared/core/quotas.ts';
import { appliancesForRecipe } from '../_shared/recipes/enrich/recipeAppliances.ts';
import { createAuthedSupabase, extractVideoIdForPlatform, findExistingRecipeForUser } from '../_shared/core/recipeLookup.ts';
import { createServiceSupabase } from '../_shared/core/supabaseAdmin.ts';
import { normalizeRecipeTags } from '../_shared/recipes/tags.ts';
import { fitRecipeToLimits } from '../_shared/recipes/recipeLimits.ts';
import { fetchTikTokMeta } from '../_shared/extraction/sources/tiktok.ts';
import { logUsageEvent } from '../_shared/core/usageLog.ts';
import { fetchWebRecipeMeta } from '../_shared/extraction/webRecipe.ts';
import { pageReadLogger, type PageReadEvent } from '../_shared/extraction/pageReader.ts';
import { fetchYouTubeMeta } from '../_shared/extraction/sources/youtube.ts';

/** `needs_clarification` is sent only to apps that send `can_clarify: true` (ADR 035). */
type JobStatus = 'full' | 'partial' | 'failed' | 'coming_soon' | 'needs_clarification';

/**
 * POST { url | image_base64, guest_install_id?, language?, already_gated?,
 *        can_clarify?, clarification?: { answers, skipped }, dish_guess? }
 * Invents a home-cook recipe after a food gate. Same 1-credit charge as Snap.
 * PIN-64: a photo from an app with `can_clarify` may first get { status: 'needs_clarification',
 * questions, dish_guess } with no charge; the app sends the same photo and request_id back with
 * `clarification` (and `already_gated`, `dish_guess`), and the answers steer the recipe.
 */
serve('invent-recipe', async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const started = Date.now();
  let url = '';
  let imageBase64: string | null = null;
  let imageMime = 'image/jpeg';
  let guestInstallId: string | null = null;
  let requestId: string = crypto.randomUUID();
  let language = 'en';
  let alreadyGated = false;
  let canClarify = false;
  let clarificationReply: ClarificationReply | null = null;
  let echoedDishGuess = '';
  try {
    const body = await req.json();
    url = String(body.url ?? '').trim();
    const rawImage = body.image_base64 ?? body.imageBase64;
    if (typeof rawImage === 'string' && rawImage.trim().length > 80) {
      const trimmed = rawImage.trim();
      const dataUrl = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (dataUrl) {
        imageMime = dataUrl[1];
        imageBase64 = dataUrl[2];
      } else {
        imageBase64 = trimmed.replace(/\s/g, '');
        if (typeof body.image_mime === 'string' && body.image_mime.startsWith('image/')) {
          imageMime = body.image_mime;
        }
      }
      if (imageBase64.length > 2_000_000) {
        return jsonResponse({ error: 'Image is too large. Try a smaller photo.' }, 400);
      }
    }
    const rawInstall = body.guest_install_id ?? body.guestInstallId;
    if (typeof rawInstall === 'string' && rawInstall.trim().length >= 8) {
      guestInstallId = rawInstall.trim().slice(0, 128);
    }
    const rawRequestId = body.request_id ?? body.requestId;
    if (typeof rawRequestId === 'string' && rawRequestId.trim().length >= 8) {
      requestId = rawRequestId.trim().slice(0, 128);
    }
    if (typeof body.language === 'string' && /^[a-z]{2}$/i.test(body.language.trim())) {
      language = body.language.trim().toLowerCase();
    }
    alreadyGated = body.already_gated === true || body.alreadyGated === true;
    canClarify = body.can_clarify === true;
    clarificationReply = sanitizeClarificationReply(body.clarification);
    echoedDishGuess = sanitizeDishGuess(body.dish_guess);
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  if (!url && !imageBase64) {
    return jsonResponse({ error: 'Missing "url" or "image_base64" in request body' }, 400);
  }

  const platform: Platform = imageBase64 ? 'photo' : detectPlatform(url);
  if (platform !== 'photo' && !LIVE_PLATFORMS.includes(platform)) {
    return jsonResponse({
      status: 'coming_soon' as JobStatus,
      platform,
      message:
        platform === 'unknown'
          ? "We couldn't recognize that link. Try a YouTube, Instagram, TikTok, Facebook, Pinterest, or recipe website link."
          : `${capitalize(platform)} support is coming soon — we're starting with YouTube.`,
    });
  }

  const authHeader = req.headers.get('Authorization');
  if (platform === 'facebook' && authHeader) {
    // PIN-66: resolve a share link to its reel or post, so a repeat is recognised before a scrape.
    url = await resolveFacebookShareLink(url);
  }
  if (platform === 'pinterest') {
    // PIN-70: pin.it names its pin only after two redirects.
    url = await resolvePinterestShortLink(url);
  }

  const contentId = platform === 'photo' ? null : extractVideoIdForPlatform(url, platform);
  if (platform === 'youtube' && !contentId) {
    return jsonResponse({
      status: 'failed' as JobStatus,
      platform,
      code: 'invalid_url',
      message: "That doesn't look like a valid YouTube video link.",
    });
  }
  if (platform === 'instagram' && !contentId) {
    return jsonResponse({
      status: 'failed' as JobStatus,
      platform,
      code: 'invalid_url',
      message: "That doesn't look like a valid Instagram reel or post link.",
    });
  }
  if (platform === 'pinterest' && !contentId) {
    return jsonResponse({
      status: 'failed' as JobStatus,
      platform,
      code: 'invalid_url',
      message: "That doesn't look like a Pinterest pin. Open the pin and share it.",
    });
  }

  const admin = createServiceSupabase();
  let userId: string | null = null;
  let creditReservation: CreditReservation | null = null;
  let guestReservation: GuestExtractionReservation | null = null;
  let compensationPending = false;
  const authedClient = authHeader ? createAuthedSupabase(authHeader) : null;
  if (authedClient) {
    const {
      data: { user },
    } = await authedClient.auth.getUser();
    userId = user?.id ?? null;

    if (userId && admin && platform !== 'photo') {
      const existing = await findExistingRecipeForUser(
        authedClient,
        url,
        platform,
        contentId,
        'invented',
      );
      if (existing) {
        await logUsageEvent(admin, {
          userId,
          action: 'invent',
          platform,
          status: 'cached',
          tokensCharged: 0,
          durationMs: Date.now() - started,
          metadata: { cached: true },
        });
        const quota = await canStartExtract(admin, userId);
        return jsonResponse({
          status: existing.extraction_status ?? 'full',
          platform,
          recipe: existing,
          cached: true,
          tokens_charged: 0,
          ...quotaFields(quota.snapshot),
        });
      }
    }
  }

  if (userId && !admin) {
    return jsonResponse(
      {
        status: 'failed' as JobStatus,
        platform,
        code: 'metering_error',
        message: quotaBlockMessage('metering_error'),
      },
      500,
    );
  }

  let guestRemaining: number | null = null;
  if (!userId) {
    return jsonResponse(
      {
        status: 'failed' as JobStatus,
        platform,
        code: 'auth_required',
        message: 'Sign up to invent recipes.',
      },
      401,
    );
  }

  // No credits: say so now, before the scrape and model calls below cost anything. The
  // reservation further down is still the real check.
  if (admin) {
    const precheck = await canStartExtract(admin, userId);
    if (!precheck.ok && precheck.code === 'insufficient_credits') {
      return jsonResponse(
        {
          status: 'failed' as JobStatus,
          platform,
          code: 'insufficient_credits',
          message: quotaBlockMessage('insufficient_credits'),
          ...quotaFields(precheck.snapshot),
        },
        402,
      );
    }
  }

  // The credit pays for this link or photo only; a reused request id can't buy another.
  // Taken before the thumbnail fallback below can replace imageBase64.
  const creditScope = url
    ? `invent|${platform}|${contentId ?? url}`
    : `invent|photo|${imageBase64 ?? ''}`;

  // Every uploaded photo is kept, whatever the outcome, until the account is deleted. When this
  // call may answer with clarifying questions only, it is kept once the gate has decided, or when
  // the call fails or returns early, so a photo that gets questions is stored by the call that
  // writes its recipe, not twice (PIN-64).
  const questionsDone = clarificationReply !== null;
  let uploadedPhoto: Promise<string | undefined> | null = null;
  const keepPhoto = () => (uploadedPhoto ??= keepUploadedPhoto(platform, imageBase64, imageMime, userId));
  if (!mayAskClarifyingQuestions({ platform, canClarify, questionsDone })) keepPhoto();

  try {
    let meta: PlatformMeta | null = null;
    let scrapeCredits = 0;
    let imageUrl: string | null = null;
    let sourceVideoUrl: string | null = null;
    let originalUrl: string | null = null;
    let durationSeconds: number | undefined;
    let usedInstagramVideoDownload = false;
    // `out_of_time` only comes back when a deadline is passed to the ladder, which invent doesn't.
    let videoSkippedReason: 'too_long' | 'out_of_time' | undefined;

    if (platform !== 'photo') {
      meta = await fetchPlatformMeta(
        platform,
        url,
        contentId,
        pageReadLogger(admin, { userId, guestInstallId, forAction: 'invent' }),
      );
    }

    if (!admin) {
      keepPhoto();
      return jsonResponse(
        { status: 'failed' as JobStatus, platform, code: 'metering_error', message: 'metering_error' },
        500,
      );
    }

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

    // PIN-70: a pin that links to a recipe site came back as that page, and is read as one.
    const ladderPlatform: Platform = meta?.readAs === 'web' ? 'web' : platform;

    // A photo post with no caption, or a video too long to watch: the post picture is all there is.
    const postPictureOnly = inventsFromPostPicture(ladderPlatform, meta);

    let gateKind: import('../_shared/extraction/contentGate.ts').ContentKind = alreadyGated ? 'plated_dish' : 'mixed';
    // The second call of a clarified photo skips the gate, so the app echoes the first call's guess.
    let dishGuess = echoedDishGuess;
    let clarification: DishClarification | undefined;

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
      let gate = await runContentGate({
        admin,
        userId,
        guestInstallId,
        input: gateInput,
        options: clarifyRan ? { clarify: { language } } : undefined,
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
        gate = await runContentGate({ admin, userId, guestInstallId, input: gateInput });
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
        const ask = shouldAskClarifyingQuestions(clarification);
        if (!ask) keepPhoto();

        await logUsageEvent(admin, {
          userId,
          guestInstallId: userId ? null : guestInstallId,
          action: 'content_gate',
          platform,
          status: inventGateLogStatus(gatePlan, gate.kind),
          usages: gate.usage ? [gate.usage] : [],
          tokensCharged: 0,
          durationMs: Date.now() - started,
          metadata: {
            kind: gate.kind,
            dish_guess: gate.dishGuess,
            job: 'invent',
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

    if (postPictureOnly && !imageBase64) {
      const thumbUrl =
        meta?.thumbnailUrl ?? (platform === 'youtube' && contentId ? youTubeThumbnail(contentId) : null);
      if (thumbUrl) {
        const fetched = await fetchImageAsBase64({
          sourceUrl: thumbUrl,
          referer: thumbnailRefererForPlatform(platform),
        });
        if (fetched) {
          imageBase64 = fetched.base64;
          imageMime = fetched.mimeType;
        }
      }
    }

    if (userId) {
      const reserved = await reserveSignedInExtract(admin, userId, requestId, {
        scope: creditScope,
        replayWindowMs: CREDIT_REPLAY_WINDOW_MS,
      });
      if (!reserved.ok) {
        return jsonResponse(
          {
            status: 'failed' as JobStatus,
            platform,
            code: reserved.code,
            message: quotaBlockMessage(reserved.code),
            ...quotaFields(reserved.snapshot),
          },
          reserved.code === 'metering_error' ? 500 : 402,
        );
      }
      creditReservation = reserved.reservation;
    } else if (guestInstallId) {
      const reserved = await reserveGuestExtraction(admin, guestInstallId, requestId);
      if ('error' in reserved) {
        return jsonResponse(
          {
            status: 'failed' as JobStatus,
            platform,
            code: 'metering_error',
            message: 'Could not verify your free extraction allowance. Please try again.',
          },
          500,
        );
      }
      if ('blocked' in reserved) {
        return jsonResponse(
          {
            status: 'failed' as JobStatus,
            platform,
            code: 'guest_limit',
            message: `You've used your ${GUEST_EXTRACT_LIMIT} free recipe extractions. Sign up to keep going.`,
            guest_extracts_remaining: 0,
          },
          429,
        );
      }
      guestReservation = reserved.reservation;
      guestRemaining = guestReservation.remaining;
    }

    let llmRecipe;
    let usages: import('../_shared/llm/pricing.ts').LlmUsageSnapshot[] = [];

    if (imageBase64 && (platform === 'photo' || postPictureOnly)) {
      const fromImage = await inventRecipeFromImage({
        imageBase64,
        mimeType: imageMime,
        language,
        clarifications: platform === 'photo' ? clarificationReply?.answers : undefined,
      });
      llmRecipe = fromImage.recipe;
      if (fromImage.usage) usages = [fromImage.usage];
      if (platform === 'photo') {
        originalUrl = null;
      } else {
        const resolvedContentId = meta?.contentId ?? contentId;
        originalUrl = canonicalOriginalUrl(platform, resolvedContentId, url, meta?.canonicalUrl);
        imageUrl = await resolveThumbnail(platform, resolvedContentId, meta ?? { topComments: [] });
        scrapeCredits = estimateScrapeCredits(platform, false) + (meta?.scrapeCredits ?? 0);
        durationSeconds = meta?.durationSeconds;
      }
    } else {
      const ladder = await inventRecipeWithLadder(
        {
          platform: ladderPlatform,
          sourceUrl: url,
          videoUrl: ladderPlatform === 'web' ? undefined : meta?.videoUrl,
          durationSeconds: ladderPlatform === 'web' ? undefined : meta?.durationSeconds,
          description: meta?.description,
          captions: meta?.captions,
          topComments: meta?.topComments ?? [],
        },
        language,
      );
      llmRecipe = ladder.recipe;
      usages = ladder.usages;
      usedInstagramVideoDownload = ladder.usedInstagramVideoDownload === true;
      videoSkippedReason = ladder.videoSkippedReason;
      scrapeCredits = estimateScrapeCredits(platform, usedInstagramVideoDownload) + (meta?.scrapeCredits ?? 0);
      const resolvedContentId = meta?.contentId ?? contentId;
      imageUrl = await resolveThumbnail(platform, resolvedContentId, meta ?? { topComments: [] });
      sourceVideoUrl = ladderPlatform === 'web' ? meta?.videoUrl ?? null : null;
      originalUrl = canonicalOriginalUrl(platform, resolvedContentId, url, meta?.canonicalUrl);
      durationSeconds = meta?.durationSeconds;
    }

    const { status, missingFields } = classifyLlmRecipe(llmRecipe);
    if (status === 'failed') {
      if (userId && creditReservation) {
        const refunded = await compensateSignedIn(
          admin,
          userId,
          creditReservation,
          videoSkippedReason === 'too_long' ? 'video_too_long' : 'no_recipe_found',
        );
        compensationPending = !refunded;
        if (refunded) creditReservation = null;
      } else if (guestInstallId && guestReservation) {
        const refunded = await compensateGuest(
          admin,
          guestInstallId,
          guestReservation,
          videoSkippedReason === 'too_long' ? 'video_too_long' : 'no_recipe_found',
        );
        compensationPending = !refunded;
        if (refunded) guestReservation = null;
      }

      let snapshot: QuotaSnapshot | null = null;
      if (userId) snapshot = (await canStartExtract(admin, userId)).snapshot;
      await logUsageEvent(admin, {
        userId,
        guestInstallId: userId ? null : guestInstallId,
        action: 'invent',
        platform,
        status: 'failed',
        usages,
        scrapecreatorsCredits: scrapeCredits,
        tokensCharged: 0,
        durationMs: Date.now() - started,
        errorMessage: 'No recipe invented',
        metadata: { duration_seconds: durationSeconds ?? null },
      });
      if (compensationPending) {
        return compensationPendingResponse(platform, guestRemaining, creditReservation);
      }
      return jsonResponse({
        status: 'failed' as JobStatus,
        platform,
        code: videoSkippedReason === 'too_long' ? 'video_too_long' : 'no_recipe',
        message: "Couldn't invent a recipe from that. Try a clearer photo of the dish.",
        tokens_charged: 0,
        ...quotaFields(snapshot),
        guest_extracts_remaining:
          guestInstallId && admin
            ? guestRemainingFromCount(await getGuestExtractCount(admin, guestInstallId))
            : guestRemaining,
      });
    }

    if (platform === 'photo' && imageBase64) {
      imageUrl = (await keepPhoto()) ?? imageUrl;
    }

    // ADR 017: never throws; a failure saves as "not analysed" (null).
    const { appliances, metadata: applianceMetadata } = await appliancesForRecipe(llmRecipe, usages);

    const recipe = fitRecipeToLimits({
      title: llmRecipe.title,
      source_language: normalizeLanguageCode(llmRecipe.source_language) || language,
      original_url: originalUrl,
      platform,
      image_url: imageUrl,
      source_video_url: sourceVideoUrl,
      ingredients: llmRecipe.ingredients,
      instructions: llmRecipe.instructions,
      servings: llmRecipe.servings > 0 ? llmRecipe.servings : 1,
      calories: normalizeStoredCalories(
        llmRecipe.calories ?? null,
        llmRecipe.servings > 0 ? llmRecipe.servings : 1,
      ),
      nutrition: normalizeStoredNutrition(llmRecipe, llmRecipe.servings > 0 ? llmRecipe.servings : 1),
      estimated_time_minutes: llmRecipe.estimated_time_minutes ?? null,
      cost_estimate: llmRecipe.cost_estimate ?? null,
      effort_level: llmRecipe.effort_level ?? null,
      extraction_status: status,
      extraction_source: 'invented' as const,
      calories_reasoning: llmRecipe.calories_reasoning?.trim() || null,
      time_reasoning: llmRecipe.time_reasoning?.trim() || null,
      tags: normalizeRecipeTags(llmRecipe.tags),
      missing_fields: missingFields,
      appliances,
    });

    let snapshot: QuotaSnapshot | null = creditReservation?.snapshot ?? null;
    if (userId && creditReservation) {
      const finalized = await finalizeSignedInExtract(admin, userId, creditReservation.reservationId);
      if (!finalized) {
        const compensated = await compensateSignedIn(admin, userId, creditReservation, 'finalize_failed', true);
        compensationPending = !compensated;
        if (compensated) {
          creditReservation = null;
          snapshot = (await canStartExtract(admin, userId)).snapshot;
        }
        return jsonResponse(
          {
            status: 'failed' as JobStatus,
            platform,
            code: compensationPending ? 'compensation_pending' : 'metering_error',
            message: quotaBlockMessage('metering_error'),
            compensation_pending: compensationPending,
            tokens_charged: compensationPending ? 1 : 0,
            ...quotaFields(snapshot),
          },
          500,
        );
      }
    } else if (guestInstallId && guestReservation) {
      const finalized = await finalizeGuestExtraction(
        admin,
        guestInstallId,
        guestReservation.reservationId,
      );
      if (!finalized) {
        const compensated = await compensateGuest(admin, guestInstallId, guestReservation, 'finalize_failed');
        compensationPending = !compensated;
        if (compensated) {
          guestReservation = null;
          guestRemaining = guestRemainingFromCount(await getGuestExtractCount(admin, guestInstallId));
        }
        return jsonResponse(
          {
            status: 'failed' as JobStatus,
            platform,
            code: compensationPending ? 'compensation_pending' : 'metering_error',
            message: 'Could not verify your free extraction allowance. Please try again.',
            compensation_pending: compensationPending,
            guest_extracts_remaining: guestRemaining,
          },
          500,
        );
      }
    }

    await logUsageEvent(admin, {
      userId,
      guestInstallId: userId ? null : guestInstallId,
      action: 'invent',
      platform,
      status,
      extractionSource: 'invented',
      usages,
      scrapecreatorsCredits: scrapeCredits,
      tokensCharged: userId ? 1 : 0,
      durationMs: Date.now() - started,
      metadata: {
        ...applianceMetadata,
        ...(clarificationReply
          ? {
            clarification: {
              answered_count: clarificationReply.answers.length,
              skipped: clarificationReply.skipped,
              used_other: clarificationReply.answers.some((a) => a.other),
            },
          }
          : {}),
      },
    });

    return jsonResponse({
      status,
      platform,
      recipe,
      dish_guess: dishGuess,
      tokens_charged: userId ? 1 : 0,
      ...quotaFields(snapshot),
      guest_extracts_remaining: guestRemaining,
    });
  } catch (err) {
    console.error('invent-recipe error:', err);
    keepPhoto();
    if (userId && creditReservation && admin) {
      const refunded = await compensateSignedIn(admin, userId, creditReservation, 'invent_error');
      compensationPending = !refunded;
      if (refunded) creditReservation = null;
    } else if (!userId && guestInstallId && guestReservation && admin) {
      const refunded = await compensateGuest(admin, guestInstallId, guestReservation, 'invent_error');
      compensationPending = !refunded;
      if (refunded) guestReservation = null;
    }
    if (!userId && guestInstallId && admin) {
      guestRemaining = guestRemainingFromCount(await getGuestExtractCount(admin, guestInstallId));
    }
    await logUsageEvent(admin, {
      userId,
      guestInstallId: userId ? null : guestInstallId,
      action: 'invent',
      platform,
      status: 'error',
      tokensCharged: 0,
      durationMs: Date.now() - started,
      errorMessage: (err instanceof Error ? err.message : String(err)).slice(0, 500),
    });
    if (compensationPending) {
      return compensationPendingResponse(platform, guestRemaining, creditReservation);
    }
    if (err instanceof FetchError) {
      return jsonResponse(
        {
          status: 'failed' as JobStatus,
          platform,
          code: 'try_again',
          message: "Couldn't invent a recipe from that. Try again in a moment.",
          guest_extracts_remaining: guestRemaining,
        },
        502,
      );
    }
    return jsonResponse(
      {
        status: 'failed' as JobStatus,
        platform,
        code: 'try_again',
        message: 'Something went wrong while inventing this recipe. Please try again.',
        guest_extracts_remaining: guestRemaining,
      },
      500,
    );
  }
});

async function compensateSignedIn(
  admin: NonNullable<ReturnType<typeof createServiceSupabase>>,
  userId: string,
  reservation: CreditReservation,
  reason: string,
  afterFinalizeFailure = false,
): Promise<boolean> {
  // A replay rides on a credit that already bought this recipe: there is nothing to give back.
  if (reservation.replayed) return true;
  const result = afterFinalizeFailure
    ? await refundSignedInExtractAfterFinalizeFailure(admin, userId, reservation.reservationId)
    : await refundSignedInExtract(admin, userId, reservation.reservationId, reason);
  if (result.confirmed) return true;
  await markSignedInExtractCompensationPending(
    admin,
    userId,
    reservation.reservationId,
    reason,
    result.error,
    { afterFinalizeFailure },
  );
  return false;
}

async function compensateGuest(
  admin: NonNullable<ReturnType<typeof createServiceSupabase>>,
  installId: string,
  reservation: GuestExtractionReservation,
  reason: string,
): Promise<boolean> {
  const result = await refundGuestExtraction(admin, installId, reservation.reservationId, reason);
  if (result.confirmed) return true;
  await markGuestExtractionCompensationPending(
    admin,
    installId,
    reservation.reservationId,
    reason,
    result.error,
  );
  return false;
}

function compensationPendingResponse(
  platform: Platform,
  guestRemaining: number | null,
  signedInReservation: CreditReservation | null,
): Response {
  return jsonResponse(
    {
      status: 'failed' as JobStatus,
      platform,
      code: 'compensation_pending',
      message: quotaBlockMessage('metering_error'),
      compensation_pending: true,
      tokens_charged: signedInReservation ? 1 : 0,
      guest_extracts_remaining: guestRemaining,
    },
    500,
  );
}

function quotaBlockMessage(code: string): string {
  return code === 'insufficient_credits' ? 'insufficient_credits' : 'metering_error';
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function normalizeLanguageCode(value: string | null | undefined): string {
  const normalized = value?.trim().toLowerCase().split(/[-_]/)[0];
  return normalized && /^[a-z]{2}$/.test(normalized) ? normalized : 'en';
}

function canonicalOriginalUrl(
  platform: Platform,
  contentId: string | null | undefined,
  url: string,
  resolvedUrl?: string | null,
): string {
  if (platform === 'youtube' && contentId) return canonicalYouTubeWatchUrl(contentId);
  if (platform === 'instagram' && contentId) return canonicalInstagramUrl(contentId);
  if (platform === 'tiktok' && contentId) return canonicalTikTokUrl(contentId);
  if (platform === 'facebook') return resolvedUrl?.trim() || canonicalFacebookUrl(url);
  if (platform === 'pinterest' && contentId) return canonicalPinterestUrl(contentId);
  return url.trim();
}

async function fetchPlatformMeta(
  platform: Platform,
  url: string,
  contentId: string | null,
  onPageRead?: (event: PageReadEvent) => Promise<void>,
): Promise<PlatformMeta> {
  switch (platform) {
    case 'youtube':
      return contentId ? await fetchYouTubeMeta(contentId) : { topComments: [] };
    case 'instagram':
      return await fetchInstagramMeta(url);
    case 'tiktok':
      return await fetchTikTokMeta(url);
    case 'facebook':
      return await fetchFacebookMeta(url);
    case 'pinterest':
      return await fetchPinterestMeta(url, { onPageRead });
    case 'web':
      return await fetchWebRecipeMeta(url, { onPageRead });
    default:
      return { topComments: [] };
  }
}

async function resolveThumbnail(
  platform: Platform,
  contentId: string | null | undefined,
  meta: PlatformMeta,
): Promise<string | null> {
  if (platform === 'youtube') {
    return meta.thumbnailUrl ?? (contentId ? youTubeThumbnail(contentId) : null);
  }
  if (
    (platform === 'instagram' || platform === 'tiktok' || platform === 'facebook' || platform === 'pinterest' ||
      platform === 'web') &&
    meta.thumbnailUrl
  ) {
    const hosted = await persistSocialThumbnail({
      sourceUrl: meta.thumbnailUrl,
      alternates: meta.thumbnailCandidates,
      platform,
      contentId,
    });
    return hosted ?? meta.thumbnailUrl;
  }
  return meta.thumbnailUrl ?? null;
}
