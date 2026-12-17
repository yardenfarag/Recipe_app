import { handler, type HandlerContext } from '../_shared/core/handler.ts';
import { jsonResponse } from '../_shared/core/cors.ts';
import { FetchError } from '../_shared/core/errors.ts';
import { classifyLlmRecipe } from '../_shared/extraction/classifyRecipe.ts';
import { aiChatLinkBody } from '../_shared/extraction/aiChatLink.ts';
import { mayAskClarifyingQuestions } from '../_shared/extraction/contentGate.ts';
import {
  compensateGuest,
  compensateSignedIn,
  compensationPendingResponse,
  type JobStatus,
  quotaBlockMessage,
} from '../_shared/extraction/inventCredit.ts';
import { runInventGate } from '../_shared/extraction/inventGate.ts';
import {
  comingSoonBody,
  fetchPlatformMeta,
  fetchPostPicture,
  inventFromSource,
  invalidLinkBody,
} from '../_shared/extraction/inventLink.ts';
import { type InventRequest, parseInventRequest } from '../_shared/extraction/inventRequest.ts';
import { inventsFromPostPicture } from '../_shared/recipes/inventSource.ts';
import { inventedRecipe } from '../_shared/recipes/inventedRecipe.ts';
import { resolveFacebookShareLink } from '../_shared/extraction/sources/facebook.ts';
import { logRejectedLink } from '../_shared/extraction/rejectedLink.ts';
import { resolveInstagramShareLink } from '../_shared/extraction/sources/instagram.ts';
import { resolvePinterestShortLink } from '../_shared/extraction/sources/pinterest.ts';
import { detectPlatform, LIVE_PLATFORMS, type Platform } from '../_shared/extraction/platform.ts';
import type { PlatformMeta } from '../_shared/extraction/platformMeta.ts';
import { keepUploadedPhoto } from '../_shared/extraction/persistThumbnail.ts';
import { imageLinkAsPhoto } from '../_shared/extraction/imageLink.ts';
import { GUEST_EXTRACT_LIMIT } from '../_shared/llm/pricing.ts';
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
  reserveGuestExtraction,
  reserveSignedInExtract,
} from '../_shared/core/quotas.ts';
import { appliancesForRecipe } from '../_shared/recipes/enrich/recipeAppliances.ts';
import { createAuthedSupabase, extractVideoIdForPlatform, findExistingRecipeForUser } from '../_shared/core/recipeLookup.ts';
import { logUsageEvent } from '../_shared/core/usageLog.ts';
import { pageReadLogger } from '../_shared/extraction/pageReader.ts';

/**
 * POST { url | image_base64, guest_install_id?, language?, already_gated?,
 *        can_clarify?, clarification?: { answers, skipped }, dish_guess? }
 * Invents a home-cook recipe after a food gate. Same 1-credit charge as Snap.
 * PIN-64: a photo from an app with `can_clarify` may first get { status: 'needs_clarification',
 * questions, dish_guess } with no charge; the app sends the same photo and request_id back with
 * `clarification` (and `already_gated`, `dish_guess`), and the answers steer the recipe.
 *
 * The request is read and checked before sign-in, as it always was, so the wrapper does no auth: the sign-in code
 * stays below, where it was. A bad request keeps its old `{ error }` 400 (inventRequest.ts).
 */
handler({ name: 'invent-recipe', auth: 'none', legacyErrorShape: true, input: parseInventRequest }, invent);

async function invent({ req, input, admin, startedAt }: HandlerContext<'none', InventRequest>): Promise<Response> {
  const started = startedAt;
  const { guestInstallId, requestId, language, alreadyGated, canClarify, clarificationReply } = input;
  let { url, imageBase64, imageMime } = input;

  // A link straight to a picture is guessed from like an uploaded photo (imageLink.ts).
  if (!imageBase64 && detectPlatform(url) === 'web') {
    const picture = await imageLinkAsPhoto(url);
    if (picture) ({ base64: imageBase64, mimeType: imageMime } = picture);
  }

  const platform: Platform = imageBase64 ? 'photo' : detectPlatform(url);
  if (platform !== 'photo' && !LIVE_PLATFORMS.includes(platform)) {
    return jsonResponse(comingSoonBody(platform));
  }

  const authHeader = req.headers.get('Authorization');
  // A shared AI chat can't be read (aiChatLink.ts).
  const chatLink = platform === 'web' ? aiChatLinkBody(url) : null;
  if (chatLink) {
    const signedIn = authHeader ? await createAuthedSupabase(authHeader)?.auth.getUser().catch(() => null) : null;
    await logRejectedLink(admin, {
      action: 'invent',
      userId: signedIn?.data.user?.id,
      platform,
      url,
      startedAt: started,
      reason: 'ai_chat_link',
    });
    return jsonResponse(chatLink);
  }
  if (platform === 'facebook' && authHeader) {
    // PIN-66: resolve a share link to its reel or post, so a repeat is recognised before a scrape.
    url = await resolveFacebookShareLink(url);
  }
  if (platform === 'instagram' && authHeader) {
    // A share link only names its reel or post after a redirect, and its code is not the post's id.
    url = await resolveInstagramShareLink(url);
  }
  if (platform === 'pinterest') {
    // PIN-70: pin.it names its pin only after two redirects.
    url = await resolvePinterestShortLink(url);
  }

  const contentId = platform === 'photo' ? null : extractVideoIdForPlatform(url, platform);
  const invalidLink = invalidLinkBody(platform, contentId);
  if (invalidLink) {
    const signedIn = authHeader ? await createAuthedSupabase(authHeader)?.auth.getUser().catch(() => null) : null;
    await logRejectedLink(admin, {
      action: 'invent',
      userId: signedIn?.data.user?.id,
      platform,
      url,
      startedAt: started,
    });
    return jsonResponse(invalidLink);
  }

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

    if (userId && platform !== 'photo') {
      const existing = await findExistingRecipeForUser(authedClient, url, platform, contentId, 'invented');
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

    if (platform !== 'photo') {
      meta = await fetchPlatformMeta(
        platform,
        url,
        contentId,
        pageReadLogger(admin, { userId, guestInstallId, forAction: 'invent' }),
      );
    }

    // PIN-70: a pin that links to a recipe site came back as that page, and is read as one.
    const ladderPlatform: Platform = meta?.readAs === 'web' ? 'web' : platform;

    // A photo post with no caption, or a video too long to watch: the post picture is all there is.
    const postPictureOnly = inventsFromPostPicture(ladderPlatform, meta);

    const gate = await runInventGate({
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
      echoedDishGuess: input.echoedDishGuess,
      started,
      keepPhoto,
    });
    if (gate instanceof Response) return gate;
    const { dishGuess } = gate;

    if (postPictureOnly && !imageBase64) {
      const fetched = await fetchPostPicture(platform, contentId, meta);
      if (fetched) {
        imageBase64 = fetched.base64;
        imageMime = fetched.mimeType;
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

    const invented = await inventFromSource({
      platform,
      ladderPlatform,
      postPictureOnly,
      url,
      contentId,
      meta,
      imageBase64,
      imageMime,
      language,
      clarificationReply,
    });
    const { llmRecipe, usages, scrapeCredits, sourceVideoUrl, originalUrl, durationSeconds, videoSkippedReason } =
      invented;
    let { imageUrl } = invented;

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
        guest_extracts_remaining: guestInstallId
          ? guestRemainingFromCount(await getGuestExtractCount(admin, guestInstallId))
          : guestRemaining,
      });
    }

    if (platform === 'photo' && imageBase64) {
      imageUrl = (await keepPhoto()) ?? imageUrl;
    }

    // ADR 017: never throws; a failure saves as "not analysed" (null).
    const { appliances, metadata: applianceMetadata } = await appliancesForRecipe(llmRecipe, usages);

    const recipe = inventedRecipe(llmRecipe, {
      language,
      originalUrl,
      platform,
      imageUrl,
      sourceVideoUrl,
      aiLabel: meta?.aiLabel ?? null,
      status,
      missingFields,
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
    if (userId && creditReservation) {
      const refunded = await compensateSignedIn(admin, userId, creditReservation, 'invent_error');
      compensationPending = !refunded;
      if (refunded) creditReservation = null;
    } else if (!userId && guestInstallId && guestReservation) {
      const refunded = await compensateGuest(admin, guestInstallId, guestReservation, 'invent_error');
      compensationPending = !refunded;
      if (refunded) guestReservation = null;
    }
    if (!userId && guestInstallId) {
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
}
