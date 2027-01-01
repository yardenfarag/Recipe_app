import { handler, type HandlerContext, HttpError } from '../_shared/core/handler.ts';
import { normalizeStoredCalories } from '../_shared/recipes/calories.ts';
import { normalizeStoredNutrition } from '../_shared/recipes/nutrition.ts';
import { piecesOf } from '../_shared/recipes/pieces.ts';
import { jsonResponse } from '../_shared/core/cors.ts';
import { FetchError } from '../_shared/core/errors.ts';
import { type ExtractRequest, parseExtractRequest, pdfRejectBody } from '../_shared/extraction/extractRequest.ts';
import { fetchErrorInfo } from '../_shared/extraction/fetchErrorMessage.ts';
import { closeWorkedImport, type FailedLink, recordFailedImport } from '../_shared/extraction/failedImports.ts';
import { classifyLlmRecipe } from '../_shared/extraction/classifyRecipe.ts';
import {
  buildContentGateInput,
  gateRejectionReason,
  runContentGate,
  secondOpinionMetadata,
  shouldSkipThinSocialGate,
  stopsAtLooksLikeDish,
} from '../_shared/extraction/contentGate.ts';
import {
  beforeDeadline,
  beginTextExtraction,
  beginVideoDownload,
  type DishPhotoAnswer,
  extractRecipeFromImage,
  extractRecipeWithLadder,
  type ExtractInput,
  LlmRecipe,
} from '../_shared/extraction/recipeExtraction.ts';
import { fetchFacebookMeta, resolveFacebookShareLink } from '../_shared/extraction/sources/facebook.ts';
import { fetchPinterestMeta, resolvePinterestShortLink } from '../_shared/extraction/sources/pinterest.ts';
import { aiChatLinkBody } from '../_shared/extraction/aiChatLink.ts';
import { invalidLinkBody } from '../_shared/extraction/inventLink.ts';
import { logRejectedLink } from '../_shared/extraction/rejectedLink.ts';
import { fetchInstagramMeta, resolveInstagramShareLink } from '../_shared/extraction/sources/instagram.ts';
import {
  appliedExtractRoute,
  decideExtractRoute,
  downloadsVideoEarly,
  type ExtractGateDecision,
  type ExtractRoute,
  readsVideoAlongsideText,
  shouldRunExtractGate,
  skipsTextStep,
} from '../_shared/llm/jev.ts';
import {
  canonicalFacebookUrl,
  canonicalInstagramUrl,
  canonicalPinterestUrl,
  canonicalTikTokUrl,
  canonicalYouTubeWatchUrl,
  detectPlatform,
  LIVE_PLATFORMS,
  type Platform,
  youTubeThumbnail,
} from '../_shared/extraction/platform.ts';
import type { PlatformMeta } from '../_shared/extraction/platformMeta.ts';
import { keepUploadedPhoto, persistSocialThumbnail } from '../_shared/extraction/persistThumbnail.ts';
import { resolvePhotoCover } from '../_shared/extraction/photoCover.ts';
import { imageLinkAsPhoto } from '../_shared/extraction/imageLink.ts';
import { createStepTimer } from '../_shared/extraction/stepTimings.ts';
import {
  draftEvent,
  type ReportProgress,
  streamImport,
  wantsStages,
} from '../_shared/extraction/importStream.ts';
import type { VideoPrefetch } from '../_shared/extraction/videoInput.ts';
import {
  type DecodedPdf,
  extractRecipeFromPdf,
  type PdfRoute,
  type PdfText,
  readPdfText,
  scannedPageCount,
} from '../_shared/extraction/pdfRecipe.ts';
import {
  extractRecipeFromText,
  TEXT_RECIPE_ORIGIN,
  textGateInput,
  textGateOutcome,
  textMetadata,
} from '../_shared/extraction/textRecipe.ts';
import { reserveDailyAiUsage } from '../_shared/core/dailyAiUsage.ts';
import {
  CONTENT_GATE_DAILY_LIMIT,
  estimateScrapeCredits,
  GUEST_EXTRACT_LIMIT,
} from '../_shared/llm/pricing.ts';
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
import { type AmountGuess, blankAmountRows } from '../_shared/recipes/amountGuess.ts';
import { guessAmounts, withGuesses } from '../_shared/recipes/enrich/guessAmounts.ts';
import {
  type EstimatePatch,
  estimateMissing,
  missingEstimates,
  patchedFields,
  withoutOtherLanguageTags,
  withoutPlaceholderCalories,
} from '../_shared/recipes/enrich/missingEstimates.ts';
import { needsParts, withParts, workOutParts } from '../_shared/recipes/enrich/workOutParts.ts';
import { estimateRecipeFields } from '../_shared/recipes/recipeEstimates.ts';
import {
  createAuthedSupabase,
  extractVideoIdForPlatform,
  findExistingRecipeForUser,
} from '../_shared/core/recipeLookup.ts';
import type { Db } from '../_shared/core/supabaseAdmin.ts';
import { normalizeRecipeTags } from '../_shared/recipes/tags.ts';
import { fitRecipeToLimits } from '../_shared/recipes/recipeLimits.ts';
import { fetchTikTokMeta } from '../_shared/extraction/sources/tiktok.ts';
import { logUsageEvent } from '../_shared/core/usageLog.ts';
import { formatMaxVideoDurationLabel, hasWatchableVideo, isVideoTooLong } from '../_shared/extraction/videoLimits.ts';
import { fetchWebRecipeMeta } from '../_shared/extraction/webRecipe.ts';
import { pageReadLogger, type PageReadEvent } from '../_shared/extraction/pageReader.ts';
import { fetchYouTubeMeta } from '../_shared/extraction/sources/youtube.ts';
import {
  type ImportTranslation,
  importTranslationAnswer,
  importTranslationTarget,
  supabaseImportTranslationDeps,
  translateForImport,
} from '../_shared/recipes/enrich/importTranslation.ts';
import { labelExtractedRecipe } from '../_shared/recipes/enrich/recipeLabelsOnSave.ts';
import { keepRecipeNotes, startRecipeCheck } from '../_shared/recipes/enrich/recipeNotes.ts';
import { translateExtractedRecipe } from '../_shared/recipes/enrich/recipeTranslationsOnSave.ts';
import { sameTranslationText } from '../_shared/recipes/translationTargets.ts';
import {
  findRecipeCard,
  hubCardToExtractRecipe,
  type HubPublishDecision,
  logHubDecision,
  publishRecipeCard,
  touchRecipeCardHit,
  userContributesToHub,
} from '../_shared/recipes/recipeCards.ts';
import { petsNamedInTreat } from '../_shared/recipes/petTreats.ts';

/** The apps show their own words for `not_eaten` (snap.notEaten); this is what an app without them may show. */
const NOT_EATEN_MESSAGE = "This is something to use, not to eat. Pinch only saves food and drink, so we didn't import it.";

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

// Response contract consumed by the app (mirrors ExtractionResult in ADR 004).
type ExtractionStatus = 'full' | 'partial' | 'failed' | 'coming_soon';

/** What the request sent: a link's platform, `photo` (a photo or a PDF), or `text` (a written recipe, ADR 032). */
type InputPlatform = Platform | 'text';

/**
 * Supabase answers 504 when a request sends nothing for 150 s, and the app then can't tell
 * whether the credit was spent. Every extraction answers by this point instead.
 */
const RESPONSE_DEADLINE_MS = 138_000;
/** Kept free after the ladder for the thumbnail, appliances, the credit and the Hub. */
const AFTER_LADDER_MS = 22_000;
/** Below this much time left, the appliance call is skipped (ADR 017: saved as not analysed). */
const MIN_APPLIANCES_MS = 8_000;
/**
 * The thumbnail's copy to Storage runs while the post is read. An answer this close to the deadline stops waiting
 * for it; the CDN URL is kept.
 */
const THUMBNAIL_GIVE_UP_MS = 3_000;
/** Kept free after the translation an app waits for (PIN-252), for the answer itself. */
const AFTER_TRANSLATION_MS = 5_000;

/**
 * Work the answer doesn't depend on (a log row): it finishes after the response has gone out. Where there is no
 * background runtime (a local run, a test) it is waited for, so nothing is left running.
 */
function afterResponse(work: Promise<unknown>): Promise<void> {
  const settled = work.then(
    () => {},
    (error) => console.error('[extract-recipe] background work failed', error),
  );
  if (typeof EdgeRuntime === 'undefined') return settled;
  EdgeRuntime.waitUntil(settled);
  return Promise.resolve();
}

/**
 * POST { url | image_base64 | pdf_base64 | text, guest_install_id? } -> { status, platform, recipe?, message?, cached?, ... }
 *
 * A PDF (PIN-72) imports like a photo: platform `photo`, one credit, never published to the Hub.
 * A written recipe (`text`, ADR 032: a WhatsApp message) answers with platform `text`, costs one credit, and is saved
 * as a written recipe with no link (textRecipe.ts). It is read only when no url, photo or PDF was sent.
 *
 * Detects the platform, rejects anything not yet live (ADR 003), then for
 * YouTube: returns an existing saved recipe when the URL is already in the
 * user's library, otherwise runs the content ladder (description → comments →
 * captions → video) before classifying the result.
 *
 * Guests get `auth_required` and must sign up first. Signed-in users receive
 * 10 monthly credits and can spend non-expiring purchased credits after those.
 * Cached URL re-extract is free, and so is a partial result (ADR 019).
 *
 * With `Accept: text/event-stream` the same import answers as a stream of stages, ending with that same answer
 * (importStream.ts, PIN-200). Nobody gets a stream without asking for one.
 *
 * The request is read and checked before sign-in, as it always was, so the wrapper does no auth: the sign-in code
 * stays below, where it was. A bad request keeps its old `{ error }` 400 (extractRequest.ts).
 */
handler(
  { name: 'extract-recipe', auth: 'none', legacyErrorShape: true, input: parseExtractRequest },
  (ctx) => wantsStages(ctx.req) ? streamImport((report) => extractRecipe(ctx, report)) : extractRecipe(ctx, () => {}),
);

async function extractRecipe(
  { req, input, admin, startedAt }: HandlerContext<'none', ExtractRequest>,
  report: ReportProgress,
): Promise<Response> {
  report({ type: 'stage', stage: 'reading' });
  const started = startedAt;
  const deadlineAt = started + RESPONSE_DEADLINE_MS;
  const ladderDeadlineAt = deadlineAt - AFTER_LADDER_MS;
  const { pdf, recipeText, guestInstallId, requestId, forceExtract, appLanguage, waitForTranslation } = input;
  let { imageBase64, imageMime } = input;
  let url = input.url;
  /** Where the time went, for the import's usage row (stepTimings.ts). */
  const timer = createStepTimer();

  // Sign-in is checked while the link is looked at (a picture link, a share link's redirects): neither needs the
  // other. It is read below, where the sign-in check always was.
  const authHeader = req.headers.get('Authorization');
  const authedClient = authHeader ? createAuthedSupabase(authHeader) : null;
  const signingIn = authedClient ? authedClient.auth.getUser() : null;
  // An answer thrown before it is read (a link Pinch can't import) must not leave a failure unhandled.
  signingIn?.catch(() => {});

  // A link straight to a picture is Snapped like an uploaded photo (imageLink.ts).
  if (!imageBase64 && !pdf && recipeText === null && detectPlatform(url) === 'web') {
    const picture = await imageLinkAsPhoto(url);
    if (picture) ({ base64: imageBase64, mimeType: imageMime } = picture);
  }

  const platform: InputPlatform = recipeText !== null
    ? 'text'
    : imageBase64 || pdf
    ? 'photo'
    : detectPlatform(url);

  // ADR 003 — staged rollout: reject non-live platforms with a clear message.
  if (platform !== 'photo' && platform !== 'text' && !LIVE_PLATFORMS.includes(platform)) {
    throw HttpError.withBody(200, {
      status: 'coming_soon' as ExtractionStatus,
      platform,
      message:
        platform === 'unknown'
          ? "We couldn't recognize that link. Try a YouTube, Instagram, TikTok, Facebook, Pinterest, or recipe website link."
          : `${capitalize(platform)} support is coming soon — we're starting with YouTube.`,
    });
  }

  // A shared AI chat can't be read. Said before the sign-in, the lookups and the food check.
  const chatLink = platform === 'web' ? aiChatLinkBody(url) : null;
  if (chatLink) {
    const userId = (await signingIn?.catch(() => null))?.data.user?.id;
    await afterResponse(
      logRejectedLink(admin, { action: 'extract', userId, platform, url, startedAt: started, reason: 'ai_chat_link' }),
    );
    throw HttpError.withBody(200, chatLink);
  }

  if (platform === 'facebook' && authHeader) {
    // PIN-66: a share link only names its reel or post after a redirect. Resolving it here lets
    // the saved-recipe check below recognise a repeat before any scrape is paid for.
    url = await resolveFacebookShareLink(url);
  }
  if (platform === 'instagram' && authHeader) {
    // A share link only names its reel or post after a redirect, and its code is not the post's id.
    url = await resolveInstagramShareLink(url);
  }
  if (platform === 'pinterest') {
    // PIN-70: pin.it only names its pin after two redirects, and the sharer's id rides along in the
    // query. Resolving here gives the saved-recipe check below the pin id, for free.
    url = await resolvePinterestShortLink(url);
  }

  const contentId = platform === 'photo' || platform === 'text' ? null : extractVideoIdForPlatform(url, platform);

  if (platform !== 'photo' && platform !== 'text' && invalidLinkBody(platform, contentId)) {
    const userId = (await signingIn?.catch(() => null))?.data.user?.id;
    await logRejectedLink(admin, { action: 'extract', userId, platform, url, startedAt: started });
  }

  if (platform === 'youtube' && !contentId) {
    throw HttpError.withBody(200, {
      status: 'failed' as ExtractionStatus,
      platform,
      message: "That doesn't look like a valid YouTube video link.",
    });
  }

  if (platform === 'instagram' && !contentId) {
    throw HttpError.withBody(200, {
      status: 'failed' as ExtractionStatus,
      platform,
      message: "That doesn't look like a valid Instagram reel or post link.",
    });
  }

  if (platform === 'pinterest' && !contentId) {
    // A board, a profile, or a pin.it link that leads to neither.
    throw HttpError.withBody(200, {
      status: 'failed' as ExtractionStatus,
      platform,
      code: 'invalid_url',
      message: "That doesn't look like a Pinterest pin. Open the pin and share it.",
    });
  }

  let userId: string | null = null;
  let creditReservation: CreditReservation | null = null;
  let guestReservation: GuestExtractionReservation | null = null;
  let compensationPending = false;
  /** The credit check, started with the two lookups below and read after them. */
  let creditCheck: ReturnType<typeof canStartExtract> | null = null;

  if (authedClient && signingIn) {
    const {
      data: { user },
    } = await signingIn;
    userId = user?.id ?? null;

    // The saved-recipe check, the Hub card and the credit check don't depend on each other, so they take one
    // round trip, not three in a row. They are still answered in the same order as before.
    const savedLookup = userId && platform !== 'photo' && platform !== 'text'
      ? findExistingRecipeForUser(authedClient, url, platform, contentId)
      : null;
    const hubLookup = !forceExtract && platform !== 'photo' && platform !== 'text'
      ? findRecipeCard(admin, platform, url, contentId)
      : null;
    creditCheck = userId ? canStartExtract(admin, userId) : null;
    // An earlier answer returns without reading the later ones.
    hubLookup?.catch(() => {});
    creditCheck?.catch(() => {});

    const existing = await savedLookup;
    if (existing && userId && platform !== 'photo' && platform !== 'text') {
      await afterResponse(closeWorkedImport(admin, { userId, platform, url, contentId }));
      return await savedRecipeResponse({ admin, existing, platform, userId, started });
    }

    const hubCard = await hubLookup;
    if (hubCard && platform !== 'photo' && platform !== 'text') {
      await afterResponse(closeWorkedImport(admin, { userId, platform, url, contentId }));
      return await recipeCardHitResponse({
        admin,
        card: hubCard,
        platform,
        userId,
        started,
      });
    }
  }

  /** What a failure is kept under, and a success closes (failedImports.ts, PIN-251). */
  const failedLink: FailedLink = { userId, platform, url, contentId };
  let guestRemaining: number | null = null;
  if (!userId) {
    throw HttpError.withBody(401, {
      status: 'failed' as ExtractionStatus,
      platform,
      code: 'auth_required',
      message: 'Sign up to extract recipes.',
    });
  }

  // No credits: say so now, before the scrape and model calls below cost anything. The
  // reservation further down is still the real check (credits can run out in between).
  const precheck = await (creditCheck ?? canStartExtract(admin, userId));
  if (!precheck.ok && precheck.code === 'insufficient_credits') {
    // The cook isn't kept waiting for the log row.
    await afterResponse(logUsageEvent(admin, {
      userId,
      action: 'extract',
      platform,
      status: 'insufficient_credits',
      tokensCharged: 0,
      durationMs: Date.now() - started,
      metadata: { request_id: requestId, precheck: true },
    }));
    throw HttpError.withBody(402, {
      status: 'failed' as ExtractionStatus,
      platform,
      code: 'insufficient_credits',
      message: quotaBlockMessage('insufficient_credits'),
      ...quotaFields(precheck.snapshot),
    });
  }

  // A PDF's pages and text are read before anything is charged: too many pages, or one that won't open, is
  // turned away here.
  let pdfText: PdfText | null = null;
  let pdfRoute: PdfRoute | null = null;
  if (pdf) {
    const read = await readPdfText(pdf.bytes);
    if (!read.ok) {
      await logUsageEvent(admin, {
        userId,
        action: 'extract',
        platform,
        status: 'failed',
        tokensCharged: 0,
        durationMs: Date.now() - started,
        errorMessage: read.code,
        metadata: { request_id: requestId, input: 'pdf', pdf_bytes: pdf.bytes.length },
      });
      throw HttpError.withBody(200, pdfRejectBody(read.code));
    }
    pdfText = read.text;
  }

  // Every uploaded photo is kept, whatever the outcome, until the account is deleted.
  const uploadedPhoto = platform === 'text'
    ? Promise.resolve(undefined)
    : keepUploadedPhoto(platform, imageBase64, imageMime, userId);

  /** The post's clip, downloading ahead of the video step. Discarded when the import ends, used or not. */
  let pendingVideo: Promise<VideoPrefetch | null> = Promise.resolve(null);
  /** How the ladder read the video, for the usage row. */
  let readMetadata: Record<string, unknown> = {};
  timer.set('checks_ms', Date.now() - started);

  // From here on, answers are returned, never thrown: the catch below refunds the credit and answers `try_again`
  // for anything thrown.
  try {
    console.log('[extract-recipe] start', {
      platform,
      url: url || null,
      hasImage: Boolean(imageBase64),
      pdfPages: pdfText?.pageCount ?? null,
      textChars: recipeText?.length ?? null,
      contentId,
      userId: Boolean(userId),
    });

    let llmRecipe: LlmRecipe;
    /** `text`: a written recipe, logged as read from text and saved as written (TEXT_RECIPE_ORIGIN). */
    let source: 'description' | 'comments' | 'captions' | 'video' | 'web' | 'photo' | 'text';
    let usages: import('../_shared/llm/pricing.ts').LlmUsageSnapshot[] = [];
    let usedInstagramVideoDownload = false;
    let videoSkippedReason: 'too_long' | 'out_of_time' | undefined;
    let scrapeCredits = 0;
    let imageUrl: string | null = null;
    let imageGenerated = false;
    /** A Snapped photo: where the dish is in it, for the cover (photoCover.ts). */
    let dishPhoto: DishPhotoAnswer | null = null;
    let coverMetadata: Record<string, unknown> = {};
    let sourceVideoUrl: string | null = null;
    let originalUrl: string | null = null;
    let durationSeconds: number | undefined;
    let meta: PlatformMeta | null = null;

    if (platform !== 'photo' && platform !== 'text') {
      meta = await timer.time('scrape_ms', () =>
        fetchPlatformMeta(
          platform,
          url,
          contentId,
          pageReadLogger(admin, { userId, guestInstallId, forAction: 'extract' }),
        ));
      console.log('[extract-recipe] meta ready', {
        platform,
        contentId: meta.contentId ?? contentId,
        hasDescription: Boolean(meta.description?.trim()),
        descriptionLen: meta.description?.trim().length ?? 0,
        comments: meta.topComments.length,
        hasCaptions: Boolean(meta.captions?.trim()),
        hasVideoUrl: Boolean(meta.videoUrl),
        videoUrlHost: meta.videoUrl ? safeHost(meta.videoUrl) : null,
        hasThumbnail: Boolean(meta.thumbnailUrl),
        durationSeconds: meta.durationSeconds ?? null,
      });

      const resolvedId = meta.contentId ?? contentId;
      if (authedClient && resolvedId && resolvedId !== contentId) {
        // The link had no id (a share or short link), so the first saved-recipe check could not
        // match. Check again now the post has named itself, before a credit is reserved.
        const existing = await findExistingRecipeForUser(
          authedClient,
          meta.canonicalUrl ?? url,
          platform,
          resolvedId,
        );
        if (existing) {
          await afterResponse(closeWorkedImport(admin, failedLink));
          return await savedRecipeResponse({ admin, existing, platform, userId, started });
        }
      }
      if (!forceExtract && resolvedId && resolvedId !== contentId) {
        const hubCard = await findRecipeCard(admin, platform, url, resolvedId);
        if (hubCard) {
          await afterResponse(closeWorkedImport(admin, failedLink));
          return await recipeCardHitResponse({
            admin,
            card: hubCard,
            platform,
            userId,
            started,
          });
        }
      }
    }

    report({ type: 'stage', stage: 'checking' });

    // PIN-70: a pin that links to a recipe site or a social post came back as that, so the ladder reads it as one.
    // Everything saved, logged and returned keeps the link's own platform.
    // A photo, a PDF or a written text has no link, so no ladder.
    const ladderPlatform: Platform | null = platform === 'photo' || platform === 'text'
      ? null
      : meta?.readAs ?? platform;

    const tooLongNoText =
      ladderPlatform !== null &&
      ladderPlatform !== 'web' &&
      isVideoTooLong(meta?.durationSeconds) &&
      !hasTextSources(meta ?? { topComments: [] });

    const ladderInput: ExtractInput | null =
      ladderPlatform === null
        ? null
        : {
            platform: ladderPlatform,
            sourceUrl: meta?.readUrl ?? url,
            videoUrl: ladderPlatform === 'web' ? undefined : meta?.videoUrl,
            durationSeconds: ladderPlatform === 'web' ? undefined : meta?.durationSeconds,
            slideUrls: ladderPlatform === 'web' ? undefined : meta?.slideUrls,
            description: meta?.description,
            captions: meta?.captions,
            topComments: meta?.topComments ?? [],
          };
    // Jev routes the post (~0.3 s) before the slow text call, alongside the food check.
    // Any error or low-confidence answer leaves today's ladder unchanged.
    const extractGate =
      ladderInput && shouldRunExtractGate(ladderInput) ? decideExtractRoute(ladderInput) : null;
    // Overlap the text model call with the food check. Video stays behind the gate.
    const pendingText = ladderInput
      ? (extractGate ?? Promise.resolve(null)).then((decision) => {
          const route = appliedExtractRoute(decision);
          if (route === 'no_recipe' && !forceExtract) return null;
          if (skipsTextStep(route, ladderInput)) return null;
          return beginTextExtraction(ladderInput, ladderDeadlineAt);
        })
      : null;
    // The clip starts downloading as soon as the router has answered, while the food check is still running
    // (videoInput.ts: prefetchVideo). The download is free. The video call itself stays behind the food check.
    if (ladderInput) {
      pendingVideo = (extractGate ?? Promise.resolve(null)).then((decision) =>
        downloadsVideoEarly(appliedExtractRoute(decision), forceExtract)
          ? beginVideoDownload(ladderInput, ladderDeadlineAt)
          : null
      );
    }

    // A PDF skips the food check: it can't send a PDF, and there is no Guess the recipe from a PDF to hand off to.
    // Reading it is the check (no recipe found is free). It still takes one of the check's daily slots, so PDFs
    // with no recipe are capped like photos with none.
    const skipGate = pdf !== null || shouldSkipThinSocialGate({
      platform,
      imageBase64,
      contentId,
      meta,
    });

    let gateKind: import('../_shared/extraction/contentGate.ts').ContentKind = 'mixed';
    let dishGuess = '';
    let kitchenPlace: import('../_shared/extraction/contentGate.ts').KitchenPlace | undefined;
    /** Something made for the body or the home, like a body scrub: the food check or the recipe reader said so. */
    let notEaten = false;

    if (pdf) {
      const slot = await reserveDailyAiUsage(admin, userId, 'content_gate', CONTENT_GATE_DAILY_LIMIT);
      if (slot !== 'ok') {
        await logUsageEvent(admin, {
          userId,
          action: 'content_gate',
          platform,
          status: slot === 'limited' ? 'daily_limit' : 'error',
          tokensCharged: 0,
          durationMs: Date.now() - started,
          metadata: { input: 'pdf', job: 'extract' },
        });
        return slot === 'limited'
          ? jsonResponse(
            { status: 'failed' as ExtractionStatus, platform, code: 'daily_limit', message: 'daily_limit' },
            429,
          )
          : jsonResponse(
            {
              status: 'failed' as ExtractionStatus,
              platform,
              code: 'gate_unavailable',
              message: 'Could not check if this is food. Please try again.',
            },
            503,
          );
      }
    }

    if (!skipGate) {
      const gate = await timer.time('food_check_ms', () =>
        runContentGate({
          admin,
          userId,
          guestInstallId,
          input: recipeText !== null ? textGateInput(recipeText) : buildContentGateInput({
            imageBase64,
            mimeType: imageMime,
            platform,
            contentId,
            meta,
            youtubeThumbnailUrl: contentId ? youTubeThumbnail(contentId) : null,
          }),
          // A cook's own photo may be of their fridge: then the app offers the pantry scan instead.
          options: { spotKitchen: platform === 'photo' },
        }));

      if (gate.status === 'limited') {
        await logUsageEvent(admin, {
          userId,
          guestInstallId: userId ? null : guestInstallId,
          action: 'content_gate',
          platform,
          status: 'daily_limit',
          tokensCharged: 0,
          durationMs: Date.now() - started,
          metadata: textMetadata(recipeText),
        });
        return jsonResponse(
          {
            status: 'failed' as ExtractionStatus,
            platform,
            code: 'daily_limit',
            message: 'daily_limit',
          },
          429,
        );
      }
      if (gate.status === 'error') {
        // The food check only saves the cost of reading posts that aren't food. When both its models fail
        // (Mistral stalled past 20 s on 10 Dec 2026 and the import failed), the import goes on as if the
        // check had said "mixed": a post with no recipe still ends as "No recipe found", with no charge.
        console.warn('[extract-recipe] food check failed; importing without it', { error: gate.error.slice(0, 200) });
        await afterResponse(logUsageEvent(admin, {
          userId,
          guestInstallId: userId ? null : guestInstallId,
          action: 'content_gate',
          platform,
          status: 'error',
          tokensCharged: 0,
          durationMs: Date.now() - started,
          errorMessage: gate.error.slice(0, 500),
          metadata: { job: 'extract', went_on_without_check: true, ...textMetadata(recipeText) },
        }));
      } else {
        gateKind = gate.kind;
        dishGuess = gate.dishGuess;
        kitchenPlace = gate.kitchenPlace;
        notEaten = gate.notEaten === true;

        // The import goes on while this row is written (afterResponse).
        await afterResponse(logUsageEvent(admin, {
          userId,
          guestInstallId: userId ? null : guestInstallId,
          action: 'content_gate',
          platform,
          status: gate.kind === 'unrelated' ? 'rejected' : 'ok',
          usages: gate.usages,
          tokensCharged: 0,
          durationMs: Date.now() - started,
          errorMessage: gate.kind === 'unrelated' ? gateRejectionReason(platform, url, gate.secondOpinion, kitchenPlace, notEaten) : null,
          metadata: {
            kind: gate.kind,
            dish_guess: gate.dishGuess,
            job: 'extract',
            ...(kitchenPlace ? { kitchen_place: kitchenPlace } : {}),
            ...(notEaten ? { not_eaten: true } : {}),
            ...secondOpinionMetadata(gate.secondOpinion),
            ...textMetadata(recipeText),
          },
        }));
      }
    }

    let extractRoute: ExtractRoute | null = null;
    let skipText = false;
    if (extractGate && ladderInput) {
      const decision = await extractGate;
      extractRoute = appliedExtractRoute(decision);
      skipText = skipsTextStep(extractRoute, ladderInput);
      timer.set('route_ms', decision.ms);
      await afterResponse(logExtractGate(admin, { decision, userId, platform, requestId, skipText, forceExtract }));
    }

    // A written text the food check turned away costs nothing. `no_recipe` (food talk, no recipe in it) leaves the
    // credit untouched like a failed find; `force_extract` reads it anyway.
    const textGate = recipeText !== null ? textGateOutcome(gateKind, forceExtract) : 'extract';
    if (textGate !== 'extract') {
      if (textGate === 'no_recipe') {
        await logUsageEvent(admin, {
          userId,
          action: 'extract',
          platform,
          status: 'failed',
          tokensCharged: 0,
          durationMs: Date.now() - started,
          errorMessage: 'content_gate: no_recipe',
          metadata: { request_id: requestId, ...textMetadata(recipeText) },
        });
      }
      return jsonResponse({
        status: 'failed' as ExtractionStatus,
        platform,
        code: textGate,
        ...(textGate === 'no_recipe' && dishGuess ? { dish_guess: dishGuess } : {}),
        ...(notEaten ? { not_eaten: true } : {}),
        message: notEaten
          ? NOT_EATEN_MESSAGE
          : textGate === 'not_food'
          ? "That doesn't look like a recipe. Try a message with the ingredients and steps."
          : "Couldn't find a recipe in this message. Try one with the ingredients and steps.",
        tokens_charged: 0,
        ...quotaFields((await canStartExtract(admin, userId)).snapshot),
      });
    }

    if (gateKind === 'unrelated') {
      return jsonResponse({
        status: 'failed' as ExtractionStatus,
        platform,
        code: 'not_food',
        ...(kitchenPlace ? { kitchen_place: kitchenPlace } : {}),
        ...(notEaten ? { not_eaten: true } : {}),
        message: notEaten
          ? NOT_EATEN_MESSAGE
          : imageBase64
          ? 'We can only Snap food, drinks, and recipes. Try a photo of the dish or a recipe card.'
          : "That doesn't look like food or a recipe. Try a cooking video, a food photo, or a recipe page.",
        tokens_charged: 0,
      });
    }

    // A photo post's slides are read like a video (slides.ts), so a dish on its first slide doesn't stop the import.
    // A single picture is what the food check already saw: a plated dish there still stops at "looks like a dish".
    const watchableVideo = ladderInput !== null && ladderInput.platform !== 'web' &&
      (hasWatchableVideo(ladderInput) || (ladderInput.slideUrls?.length ?? 0) > 1);
    if (stopsAtLooksLikeDish({ kind: gateKind, forceExtract, tooLongNoText, watchableVideo })) {
      return jsonResponse({
        status: 'failed' as ExtractionStatus,
        platform,
        code: 'looks_like_dish',
        dish_guess: dishGuess,
        message:
          tooLongNoText && gateKind !== 'plated_dish'
            ? `This video is longer than ${formatMaxVideoDurationLabel()} and has no recipe in the caption. We can guess a home version.`
            : 'This looks like a dish, not a written recipe.',
        tokens_charged: 0,
      });
    }

    if (extractRoute === 'no_recipe' && !forceExtract) {
      await logUsageEvent(admin, {
        userId,
        action: 'extract',
        platform,
        status: 'failed',
        tokensCharged: 0,
        durationMs: Date.now() - started,
        errorMessage: 'extract_gate: no_recipe',
        metadata: { request_id: requestId, extract_route: extractRoute },
      });
      // looks_like_dish, not no_recipe: shipped apps only offer "Extract anyway"
      // (force_extract, which skips Jev) for that code, so a misroute has a way out.
      return jsonResponse({
        status: 'failed' as ExtractionStatus,
        platform,
        code: 'looks_like_dish',
        dish_guess: dishGuess,
        message: "Couldn't find a recipe in this post's text.",
        tokens_charged: 0,
        ...quotaFields((await canStartExtract(admin, userId)).snapshot),
      });
    }

    const reserved = await timer.time('reserve_ms', () =>
      reserveExtractCredits({
        admin,
        userId,
        guestInstallId,
        requestId,
        // The credit pays for this link or photo only; a reused request id can't buy another.
        scope: imageBase64
          ? `photo|${imageBase64}`
          : pdf
          ? `pdf|${pdf.base64}`
          : recipeText !== null
          ? `text|${recipeText}`
          : `${platform}|${meta?.contentId ?? contentId ?? url}`,
        platform,
        started,
      }));
    if (reserved.response) return reserved.response;
    creditReservation = reserved.creditReservation;
    guestReservation = reserved.guestReservation;
    guestRemaining = reserved.guestRemaining;
    report({ type: 'stage', stage: 'writing' });

    if (pdf && pdfText) {
      const fromPdf = await timer.time(
        'read_ms',
        () => extractRecipeFromPdf({ pdf, text: pdfText!, deadlineAt: ladderDeadlineAt }),
      );
      llmRecipe = fromPdf.recipe;
      usages = fromPdf.usages;
      source = 'photo';
      originalUrl = null;
      pdfRoute = fromPdf.route;
      // Same answer as a video cut short: refunded, and the app says to try again.
      if (fromPdf.fileSkipped) videoSkippedReason = 'out_of_time';
      console.log('[extract-recipe] pdf done', {
        route: fromPdf.route,
        foundRecipe: llmRecipe.found_recipe,
        ingredients: llmRecipe.ingredients?.length ?? 0,
        instructions: llmRecipe.instructions?.length ?? 0,
      });
    } else if (platform === 'text') {
      const fromText = await timer.time(
        'read_ms',
        () => extractRecipeFromText({ text: recipeText!, deadlineAt: ladderDeadlineAt }),
      );
      llmRecipe = fromText.recipe;
      usages = fromText.usages;
      source = 'text';
      originalUrl = null;
      // Same answer as a video cut short: refunded, and the app says to try again.
      if (fromText.timedOut) videoSkippedReason = 'out_of_time';
      console.log('[extract-recipe] text done', {
        foundRecipe: llmRecipe.found_recipe,
        ingredients: llmRecipe.ingredients?.length ?? 0,
        instructions: llmRecipe.instructions?.length ?? 0,
      });
    } else if (platform === 'photo' && imageBase64) {
      const photo = imageBase64;
      const fromImage = await timer.time(
        'read_ms',
        () => extractRecipeFromImage({ imageBase64: photo, mimeType: imageMime, deadlineAt: ladderDeadlineAt }),
      );
      llmRecipe = fromImage.recipe;
      dishPhoto = fromImage.dishPhoto;
      if (fromImage.usage) usages = [fromImage.usage];
      source = 'photo';
      originalUrl = null;
    } else {
      const resolvedContentId = meta?.contentId ?? contentId;
      // The cover is copied to Storage while the post is read. It used to start once the models had answered,
      // which added the copy (a download and an upload) to every link import. Never throws: without a copy the
      // source's own link is kept, as when the copy fails.
      const thumbnailCopy = timer
        .time('thumbnail_ms', () => resolveThumbnail(platform, resolvedContentId, meta ?? { topComments: [] }))
        .catch((error) => {
          console.warn('[extract-recipe] thumbnail copy failed', error);
          return null;
        });
      const clip = await pendingVideo;
      const ladder = await timer.time('read_ms', () =>
        extractRecipeWithLadder(ladderInput!, {
          pendingText,
          skipText,
          deadlineAt: ladderDeadlineAt,
          pendingVideo: clip,
          videoAlongsideText: readsVideoAlongsideText(extractRoute),
        }));
      timer.merge(ladder.timings);
      readMetadata = {
        ...(clip ? { video_prefetched: true } : {}),
        ...(ladder.videoAlongsideText ? { video_alongside_text: ladder.videoAlongsideText } : {}),
        ...(ladder.unfinishedText ? { unfinished_text: ladder.unfinishedText } : {}),
      };
      llmRecipe = ladder.recipe;
      source = ladder.source;
      usages = ladder.usages;
      usedInstagramVideoDownload = ladder.usedInstagramVideoDownload === true;
      videoSkippedReason = ladder.videoSkippedReason;
      scrapeCredits = estimateScrapeCredits(ladderPlatform, usedInstagramVideoDownload) + (meta?.scrapeCredits ?? 0);
      imageUrl = (await beforeDeadline(thumbnailCopy, deadlineAt - THUMBNAIL_GIVE_UP_MS)) ??
        meta?.thumbnailUrl ??
        (platform === 'youtube' && resolvedContentId ? youTubeThumbnail(resolvedContentId) : null);
      sourceVideoUrl = ladderPlatform === 'web' ? meta?.videoUrl ?? null : null;
      originalUrl = canonicalOriginalUrl(platform, resolvedContentId, url, meta?.canonicalUrl);
      durationSeconds = meta?.durationSeconds;
      console.log('[extract-recipe] ladder done', {
        source,
        foundRecipe: llmRecipe.found_recipe,
        title: llmRecipe.title?.slice(0, 80),
        ingredients: llmRecipe.ingredients?.length ?? 0,
        instructions: llmRecipe.instructions?.length ?? 0,
      });
    }

    llmRecipe = withoutOtherLanguageTags(withoutPlaceholderCalories(llmRecipe));
    const { status, missingFields } = classify(llmRecipe);

    if (status === 'failed') {
      // Said before "too long" or "out of time": another try can't help.
      notEaten = llmRecipe.not_for_eating === true;
      const rejectedAsTooLong = !notEaten && videoSkippedReason === 'too_long';
      const ranOutOfTime = !notEaten && videoSkippedReason === 'out_of_time';
      if (userId && creditReservation) {
        const refunded = await compensateSignedInExtract(
          admin,
          userId,
          creditReservation,
          rejectedAsTooLong ? 'video_too_long' : ranOutOfTime ? 'out_of_time' : 'no_recipe_found',
        );
        compensationPending = !refunded;
        if (refunded) creditReservation = null;
      } else if (guestInstallId && guestReservation) {
        const refunded = await compensateGuestExtraction(
          admin,
          guestInstallId,
          guestReservation,
          rejectedAsTooLong ? 'video_too_long' : 'no_recipe_found',
        );
        compensationPending = !refunded;
        if (refunded) guestReservation = null;
      }
      // Failed finds do not consume recipe credits (same as guests).
      let snapshot: QuotaSnapshot | null = null;
      if (userId && admin) {
        const gate = await canStartExtract(admin, userId);
        snapshot = gate.snapshot;
      }

      await logUsageEvent(admin, {
        userId,
        guestInstallId: userId ? null : guestInstallId,
        action: 'extract',
        platform,
        status: rejectedAsTooLong ? 'video_too_long' : ranOutOfTime ? 'out_of_time' : 'failed',
        extractionSource: source,
        usages,
        scrapecreatorsCredits: scrapeCredits,
        tokensCharged: 0,
        durationMs: Date.now() - started,
        errorMessage: rejectedAsTooLong
          ? `duration_seconds=${durationSeconds ?? 'unknown'}`
          : ranOutOfTime
          ? `out_of_time duration_seconds=${durationSeconds ?? 'unknown'}`
          : notEaten
          ? 'not food (for the body or the home)'
          : 'No recipe found',
        metadata: {
          ...compensationMetadata(creditReservation, guestReservation, compensationPending),
          ...extractRouteMetadata(extractGate, extractRoute, requestId),
          ...dishVideoMetadata(gateKind, forceExtract),
          ...videoMetadata(durationSeconds, usedInstagramVideoDownload),
          ...pdfMetadata(pdf, pdfText, pdfRoute),
          ...textMetadata(recipeText),
          ...readMetadata,
          ...(notEaten ? { not_eaten: true } : {}),
          ...timer.metadata(),
        },
      });

      if (compensationPending) {
        return compensationPendingResponse(platform, guestRemaining, creditReservation);
      }
      return jsonResponse({
        status,
        platform,
        // A PDF gets its own code: `no_recipe` makes the apps offer Guess the recipe, which a PDF can't do.
        // `not_food`, so apps from before `not_eaten` say it isn't food and don't offer Guess the recipe.
        code: notEaten
          ? 'not_food'
          : rejectedAsTooLong
          ? 'video_too_long'
          : ranOutOfTime
          ? (pdf ? 'pdf_timed_out' : 'extraction_timeout')
          : pdf
          ? 'pdf_no_recipe'
          : 'no_recipe',
        ...(notEaten ? { not_eaten: true } : {}),
        message: notEaten
          ? NOT_EATEN_MESSAGE
          : rejectedAsTooLong
          ? `This video is longer than ${formatMaxVideoDurationLabel()}. Try a shorter clip, or a post with the recipe written in the caption.`
          : ranOutOfTime && pdf
          ? 'This PDF took too long to read. Your credit was not used. Try again in a moment.'
          : ranOutOfTime && platform === 'text'
          ? 'This message took too long to read. Your credit was not used. Try again in a moment.'
          : ranOutOfTime
          ? 'This video took too long to read. Your credit was not used. Try again in a moment, or use a post with the recipe in the caption.'
          : pdf
          ? "Couldn't find a recipe in this PDF. Try one with the recipe's ingredients and steps."
          : platform === 'text'
          ? "Couldn't find a recipe in this message. Try one with the ingredients and steps."
          : platform === 'photo'
            ? "Couldn't find a recipe in this photo. Try a clearer picture of the ingredients and steps."
            : platform === 'web'
            ? "Couldn't find a recipe on this page. Try a different link."
            : platform === 'facebook'
            ? "Couldn't find a recipe in this post. Try a different link."
            : platform === 'pinterest'
            ? "Couldn't find a recipe in this pin. Try a different link."
            : "Couldn't find a recipe in this video. Try a different link.",
        tokens_charged: 0,
        ...quotaFields(snapshot),
        guest_extracts_remaining:
          guestInstallId && admin
            ? guestRemainingFromCount(await getGuestExtractCount(admin, guestInstallId))
            : guestRemaining,
      });
    }

    if (platform === 'photo' && imageBase64) {
      imageUrl = (await uploadedPhoto) ?? imageUrl;
    }

    // ADR 019: a partial import is free and goes to the editor, whose Save recalculates
    // appliances, so don't spend a model call on them here.
    const isPartial = status === 'partial';

    // The recipe is read; only the last checks are left. A partial one goes to the editor, so it isn't shown early.
    report({ type: 'stage', stage: 'finishing' });
    const draft = isPartial ? null : draftEvent(llmRecipe);
    if (draft) report(draft);
    // The app waits for the recipe in its own language (PIN-252): said now, so its wait can show one more step.
    const sourceLanguage = normalizeLanguageCode(llmRecipe.source_language);
    const translationTarget = isPartial ? null : importTranslationTarget(
      { ...llmRecipe, source_language: sourceLanguage },
      { userId, appLanguage, waits: waitForTranslation },
    );
    if (translationTarget) report({ type: 'translation', ...translationTarget });

    // A Snapped photo's cover: the photo, the dish cut out of it, or a drawing (photoCover.ts).
    // A drawing takes ~10 s, so it runs alongside the appliance call.
    const cover = platform === 'photo' && imageBase64 && dishPhoto
      ? resolvePhotoCover({
        admin,
        answer: dishPhoto,
        imageBase64,
        mimeType: imageMime,
        userId,
        recipe: { title: llmRecipe.title, ingredients: llmRecipe.ingredients },
        partial: isPartial,
        msLeft: deadlineAt - Date.now() - 3_000,
      })
      : null;

    // ADR 017: never throws; a failure saves as "not analysed" (null).
    // Two sequential calls share what's left before the deadline; too little left, and the
    // recipe saves as "not analysed", which the editor's Save fills in later.
    const appliancesMs = deadlineAt - Date.now() - 3_000;
    // A full recipe always gets calories, time, cost and effort: the extraction model often leaves some out
    // (mostly from video), so the estimate task fills them alongside the appliance call. Out of time or a failed
    // call, and fill-recipe-estimates fills them in the saved recipe and the Hub card later.
    const missingEstimateFields = isPartial ? [] : missingEstimates(llmRecipe);
    const estimating = missingEstimateFields.length === 0
      ? Promise.resolve({ patch: {} as EstimatePatch, metadata: {} })
      : appliancesMs < MIN_APPLIANCES_MS
      ? Promise.resolve({ patch: {} as EstimatePatch, metadata: { estimates_skipped: 'out_of_time' } })
      : estimateMissing(llmRecipe, missingEstimateFields, estimateRecipeFields, Math.min(20_000, appliancesMs))
        .then(({ patch, usage }) => {
          if (usage) usages.push(usage);
          return { patch, metadata: { estimates_filled: patchedFields(patch) } };
        })
        .catch((error) => {
          console.warn('[extract-recipe] estimates failed', error);
          return {
            patch: {} as EstimatePatch,
            metadata: { estimates_error: error instanceof Error ? error.message.slice(0, 200) : String(error) },
          };
        });
    // An ingredient listed twice without headings ("olive oil" again further down) gets the headings the source left
    // out. Out of time or a failed call, and the apps list the repeat under the first.
    const workingOutParts: Promise<{ ingredients: typeof llmRecipe.ingredients; metadata: Record<string, unknown> }> =
      isPartial || appliancesMs < MIN_APPLIANCES_MS || !needsParts(llmRecipe.ingredients)
        ? Promise.resolve({ ingredients: llmRecipe.ingredients, metadata: {} })
        : workOutParts(llmRecipe, { timeoutMs: Math.min(15_000, appliancesMs) })
          .then(({ parts, usage }) => {
            if (usage) usages.push(usage);
            return {
              ingredients: parts ? withParts(llmRecipe.ingredients, parts) : llmRecipe.ingredients,
              metadata: { parts_worked_out: parts !== null },
            };
          })
          .catch((error) => {
            console.warn('[extract-recipe] ingredient parts failed', error);
            return {
              ingredients: llmRecipe.ingredients,
              metadata: { parts_error: error instanceof Error ? error.message.slice(0, 200) : String(error) },
            };
          });
    // An amount for what the source gave none for, marked as Pinch's guess (ADR 047). After the headings, which can
    // reorder the rows, and after the servings when those are being estimated: a guess is for the servings. Out of time
    // or a failed call, and fill-recipe-estimates guesses them in the saved recipe and the Hub card later.
    const guessingAmounts = (async (): Promise<{ guesses: Map<number, AmountGuess>; metadata: Record<string, unknown> }> => {
      const none = new Map<number, AmountGuess>();
      if (isPartial || blankAmountRows(llmRecipe.ingredients).length === 0 || petsNamedInTreat(llmRecipe)) {
        return { guesses: none, metadata: {} };
      }
      const { ingredients } = await workingOutParts;
      let servings = llmRecipe.servings;
      if (missingEstimateFields.includes('servings')) {
        const { patch, metadata } = await estimating;
        if (!('estimates_filled' in metadata)) return { guesses: none, metadata: { amounts_skipped: 'no_servings' } };
        servings = patch.servings ?? servings;
      }
      const msLeft = deadlineAt - Date.now() - 3_000;
      if (msLeft < MIN_APPLIANCES_MS) return { guesses: none, metadata: { amounts_skipped: 'out_of_time' } };
      const { guesses, usage } = await guessAmounts({ ...llmRecipe, servings, ingredients }, { timeoutMs: Math.min(20_000, msLeft) });
      if (usage) usages.push(usage);
      return { guesses, metadata: { amounts_guessed: guesses.size } };
    })().catch((error) => {
      console.warn('[extract-recipe] amount guesses failed', error);
      return {
        guesses: new Map<number, AmountGuess>(),
        metadata: { amounts_error: error instanceof Error ? error.message.slice(0, 200) : String(error) },
      };
    });
    // The translation the app waits for starts as soon as the words are final, next to the checks that are still
    // running. The headings can reorder the ingredient rows, so it waits for those; a guessed amount is kept beside its
    // row and changes no word. Never throws.
    let translationSettled = false;
    const translating: Promise<{ made: ImportTranslation; text: ReturnType<typeof recipeWords> | null }> | null =
      translationTarget && userId
        ? workingOutParts
          .then(async ({ ingredients }) => {
            const text = recipeWords(llmRecipe, ingredients, sourceLanguage);
            const made = await translateForImport(
              text,
              translationTarget.to,
              deadlineAt - Date.now() - AFTER_TRANSLATION_MS,
              supabaseImportTranslationDeps(admin, text, { userId, requestId, startedAt: started }),
            );
            return { made, text };
          })
          .catch((error) => {
            console.error('[extract-recipe] translation before the answer failed', error);
            const made: ImportTranslation = { status: 'failed', language: translationTarget.to, code: 'translation_failed' };
            return { made, text: null };
          })
          .finally(() => {
            translationSettled = true;
          })
        : null;
    // Does it make sense (PIN-231)? Runs next to the calls below, and nothing waits for it: notes found by the time the
    // answer goes out go with it, later ones are put on the saved recipe.
    const checking = isPartial ? null : startRecipeCheck(llmRecipe);
    const [{ appliances, metadata: applianceMetadata }, estimates, withHeadings, amounts] = await timer.time('enrich_ms', () =>
      Promise.all([
        isPartial
          ? { appliances: null, metadata: {} }
          : appliancesMs < MIN_APPLIANCES_MS
          ? { appliances: null, metadata: { appliances_skipped: 'out_of_time' } }
          : appliancesForRecipe(llmRecipe, usages, {
              timeoutMs: Math.min(15_000, Math.floor(appliancesMs / 2)),
            }),
        estimating,
        workingOutParts,
        guessingAmounts,
      ]));
    const estimatedFields: string[] = patchedFields(estimates.patch);

    if (cover) {
      const result = await cover;
      if (result.imageUrl !== undefined) imageUrl = result.imageUrl;
      imageGenerated = result.generated;
      if (result.usage) usages.push(result.usage);
      coverMetadata = result.metadata;
    }

    const recipe = fitRecipeToLimits({
      title: llmRecipe.title,
      source_language: normalizeLanguageCode(llmRecipe.source_language),
      original_url: originalUrl,
      // A written text has no link or platform: it's saved as a written recipe (ADR 018/032).
      platform: platform === 'text' ? TEXT_RECIPE_ORIGIN.platform : platform,
      image_url: imageUrl,
      // The apps save the recipe as it comes back, so a drawn cover keeps its "AI image" mark.
      ...(imageGenerated ? { image_generated: true } : {}),
      source_video_url: sourceVideoUrl,
      ai_label: meta?.aiLabel ?? null,
      ingredients: withGuesses(withHeadings.ingredients, amounts.guesses),
      instructions: llmRecipe.instructions,
      servings: llmRecipe.servings > 0 ? llmRecipe.servings : 1,
      pieces: piecesOf(llmRecipe),
      calories: normalizeStoredCalories(
        llmRecipe.calories ?? null,
        llmRecipe.servings > 0 ? llmRecipe.servings : 1,
      ),
      nutrition: normalizeStoredNutrition(llmRecipe, llmRecipe.servings > 0 ? llmRecipe.servings : 1),
      estimated_time_minutes: llmRecipe.estimated_time_minutes ?? null,
      cost_estimate: llmRecipe.cost_estimate ?? null,
      effort_level: llmRecipe.effort_level ?? null,
      extraction_status: status,
      extraction_source: source === 'text' ? TEXT_RECIPE_ORIGIN.extraction_source : source,
      calories_reasoning: llmRecipe.calories_reasoning?.trim() || null,
      time_reasoning: llmRecipe.time_reasoning?.trim() || null,
      tags: normalizeRecipeTags(llmRecipe.tags),
      missing_fields: missingFields.filter((field) => !estimatedFields.includes(field)),
      appliances,
      // Already normalised and fitted by the estimate task.
      ...estimates.patch,
    });

    let snapshot: QuotaSnapshot | null = creditReservation?.snapshot ?? null;

    if (isPartial) {
      // ADR 019: a partial import never costs a credit or a guest import, like a failed find.
      if (userId && creditReservation) {
        const refunded = await compensateSignedInExtract(admin, userId, creditReservation, 'partial_import');
        compensationPending = !refunded;
        if (refunded) creditReservation = null;
      } else if (guestInstallId && guestReservation) {
        const refunded = await compensateGuestExtraction(admin, guestInstallId, guestReservation, 'partial_import');
        compensationPending = !refunded;
        if (refunded) guestReservation = null;
      }
      if (compensationPending) {
        await logUsageEvent(admin, {
          userId,
          guestInstallId: userId ? null : guestInstallId,
          action: 'extract',
          platform,
          status: 'compensation_pending',
          extractionSource: source,
          usages,
          scrapecreatorsCredits: scrapeCredits,
          tokensCharged: 0,
          durationMs: Date.now() - started,
          errorMessage: 'partial_import',
          metadata: compensationMetadata(creditReservation, guestReservation, compensationPending),
        });
        return compensationPendingResponse(platform, guestRemaining, creditReservation);
      }
      if (userId && admin) snapshot = (await canStartExtract(admin, userId)).snapshot;
      if (!userId && guestInstallId && admin) {
        guestRemaining = guestRemainingFromCount(await getGuestExtractCount(admin, guestInstallId));
      }
    } else if (userId && admin && creditReservation) {
      const reservationId = creditReservation.reservationId;
      const finalized = await timer.time(
        'finalize_ms',
        () => finalizeSignedInExtract(admin, userId, reservationId),
      );
      if (!finalized) {
        const compensated = await compensateSignedInExtract(
          admin,
          userId,
          creditReservation,
          'finalize_failed',
          true,
        );
        const failedReservation = creditReservation;
        compensationPending = !compensated;
        if (compensated) {
          creditReservation = null;
          snapshot = (await canStartExtract(admin, userId)).snapshot;
        }
        const code = compensationPending ? 'compensation_pending' : 'metering_error';
        await logUsageEvent(admin, {
          userId,
          action: 'extract',
          platform,
          status: code,
          extractionSource: source,
          usages,
          scrapecreatorsCredits: scrapeCredits,
          tokensCharged: 0,
          durationMs: Date.now() - started,
          errorMessage: code,
          metadata: {
            request_id: requestId,
            reservation_id: failedReservation.reservationId,
            credit_source: failedReservation.source,
            compensation_pending: compensationPending,
          },
        });
        return jsonResponse(
          {
            status: 'failed' as ExtractionStatus,
            platform,
            code,
            message: quotaBlockMessage(code),
            compensation_pending: compensationPending,
            tokens_charged: compensationPending ? 1 : 0,
            ...quotaFields(snapshot),
          },
          500,
        );
      }
    } else if (guestInstallId && admin && guestReservation) {
      const finalized = await finalizeGuestExtraction(
        admin,
        guestInstallId,
        guestReservation.reservationId,
      );
      if (!finalized) {
        const compensated = await compensateGuestExtraction(
          admin,
          guestInstallId,
          guestReservation,
          'finalize_failed',
        );
        compensationPending = !compensated;
        if (compensated) {
          guestReservation = null;
          guestRemaining = guestRemainingFromCount(await getGuestExtractCount(admin, guestInstallId));
        }
        await logUsageEvent(admin, {
          guestInstallId,
          action: 'extract',
          platform,
          status: compensationPending ? 'compensation_pending' : 'metering_error',
          extractionSource: source,
          usages,
          scrapecreatorsCredits: scrapeCredits,
          tokensCharged: 0,
          durationMs: Date.now() - started,
          errorMessage: 'guest_finalize_error',
          metadata: compensationMetadata(creditReservation, guestReservation, compensationPending),
        });
        return jsonResponse(
          {
            status: 'failed' as ExtractionStatus,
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

    // Everything else is done: the answer now waits for the translation, if it isn't in yet. One made of other words
    // than the answer's (the limits cut something) is left out, and the app translates as it did before.
    let translation: ImportTranslation | null = null;
    if (translating) {
      if (!translationSettled) report({ type: 'stage', stage: 'translating' });
      const { made, text } = await timer.time('translate_ms', () => translating);
      if (made.status === 'failed' || (text && sameTranslationText(text, recipe))) translation = made;
    }

    const checkNotes = checking?.found() ?? null;
    await afterResponse(closeWorkedImport(admin, failedLink));

    // Written after the answer has gone out (afterResponse): the row is complete here, and the app isn't waiting
    // on it.
    await afterResponse(logUsageEvent(admin, {
      userId,
      guestInstallId: userId ? null : guestInstallId,
      action: 'extract',
      platform,
      status,
      extractionSource: source,
      usages,
      scrapecreatorsCredits: scrapeCredits,
      tokensCharged: userId && !isPartial ? 1 : 0,
      durationMs: Date.now() - started,
      metadata: {
        ...(creditReservation
          ? {
              ...quotaFields(snapshot),
              request_id: requestId,
              reservation_id: creditReservation.reservationId,
              credit_source: creditReservation.source,
            }
          : {}),
        ...extractRouteMetadata(extractGate, extractRoute, requestId),
        ...dishVideoMetadata(gateKind, forceExtract),
        ...videoMetadata(durationSeconds, usedInstagramVideoDownload),
        ...(meta?.aiLabel ? { ai_label: meta.aiLabel } : {}),
        ...pdfMetadata(pdf, pdfText, pdfRoute),
        ...textMetadata(recipeText),
        ...applianceMetadata,
        ...estimates.metadata,
        ...withHeadings.metadata,
        ...amounts.metadata,
        ...coverMetadata,
        ...readMetadata,
        ...(translation
          ? { translated_to: translation.language, ...(translation.status === 'failed' ? { translation_failed: translation.code } : {}) }
          : {}),
        ...timer.metadata(),
      },
    }));

    if (admin) {
      // Publishing to the Hub includes a moderation check (PIN-153) and then the diet and course
      // checks (PIN-83, PIN-224), each a model call. All run after the response, so they never slow the
      // extract down; the user's own recipe doesn't depend on them. Every full or partial
      // extraction logs whether it went to the Hub and why not (a `hub_publish` row).
      const publishStarted = Date.now();
      const deciding = (async (): Promise<HubPublishDecision> =>
        userId && !(await userContributesToHub(admin, userId))
          ? { status: 'skipped', reason: 'opted_out' }
          : await publishRecipeCard(admin, recipe, meta?.contentId ?? contentId, { userId }))();
      const publishToHub = async () => {
        const decision = await deciding;
        await logHubDecision(admin, decision, {
          userId,
          guestInstallId,
          platform,
          durationMs: Date.now() - publishStarted,
        });
        // The card's diet and course checks (or its own when there is no card) also label the cook's copy, and the
        // recipe is translated: a Hub card into every app language, a recipe of the cook's own into theirs (PIN-77,
        // PIN-205). Side by side: neither needs the other, and both must finish within the background time limit.
        await Promise.all([
          labelExtractedRecipe(admin, decision, recipe, userId ?? null, status === 'full'),
          translateExtractedRecipe(
            admin,
            decision,
            recipe,
            { userId: userId ?? null, appLanguage },
            status === 'full',
            started,
            // Made before the answer (PIN-252): not made again.
            translation?.status === 'ok' ? { [translation.language]: translation.content } : {},
          ),
        ]);
      };
      const publishing = publishToHub().catch((error) =>
        console.error('[extract-recipe] hub publish failed', error)
      );
      const keepingNotes = checking
        ? keepRecipeNotes(admin, checking, recipe, {
          userId: userId ?? null,
          guestInstallId,
          cardId: deciding.then((decision) => (decision.status === 'skipped' ? null : decision.cardId), () => null),
          inTime: checkNotes !== null,
        }).catch((error) => console.error('[extract-recipe] recipe notes failed', error))
        : null;
      const background = Promise.all([publishing, keepingNotes]);
      if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(background);
      else await background;
    }

    const treatFor = petsNamedInTreat(recipe);
    return jsonResponse({
      status,
      platform,
      recipe: { ...recipe, ...(checkNotes ? { check_notes: checkNotes } : {}), ...(treatFor ? { treat_for: treatFor } : {}) },
      // The recipe in the app's language, or that it couldn't be made; only for an app that waited for it (PIN-252).
      ...(translation ? { translation: importTranslationAnswer(translation) } : {}),
      tokens_charged: userId && !isPartial ? 1 : 0,
      ...quotaFields(snapshot),
      guest_extracts_remaining: guestRemaining,
    });
  } catch (err) {
    console.error('extract-recipe error:', err);

    if (admin && userId && creditReservation) {
      const refunded = await compensateSignedInExtract(
        admin,
        userId,
        creditReservation,
        'extraction_error',
      );
      compensationPending = !refunded;
      if (refunded) creditReservation = null;
    } else if (admin && !userId && guestInstallId && guestReservation) {
      const refunded = await compensateGuestExtraction(
        admin,
        guestInstallId,
        guestReservation,
        'extraction_error',
      );
      compensationPending = !refunded;
      if (refunded) guestReservation = null;
    }

    // Failed extractions do not consume guest quota — re-read remaining for the client.
    if (!userId && guestInstallId && admin) {
      guestRemaining = guestRemainingFromCount(await getGuestExtractCount(admin, guestInstallId));
    }

    const errorMessage = err instanceof Error ? err.message : String(err);
    const fetchFailure = err instanceof FetchError ? fetchErrorInfo(err, platform) : null;
    await logUsageEvent(admin, {
      userId,
      guestInstallId: userId ? null : guestInstallId,
      action: 'extract',
      platform,
      status: 'error',
      tokensCharged: 0,
      durationMs: Date.now() - started,
      errorMessage: errorMessage.slice(0, 500),
      // ScrapeCreators doesn't charge for a post behind an age limit.
      scrapecreatorsCredits: fetchFailure?.code === 'instagram_age_restricted' ? 0 : estimateScrapeCredits(platform, false),
      metadata: {
        // site_blocked, source_timeout…: what the person was told, so refusals can be counted by site (PIN-230).
        ...(fetchFailure ? { failure_code: fetchFailure.code } : {}),
        ...compensationMetadata(creditReservation, guestReservation, compensationPending),
        ...pdfMetadata(pdf, pdfText, pdfRoute),
        ...textMetadata(recipeText),
        ...timer.metadata(),
      },
    });
    // The link, kept 30 days so an admin can get the cook their recipe (PIN-251).
    await afterResponse(recordFailedImport(admin, failedLink, {
      code: fetchFailure?.code ?? 'try_again',
      error: errorMessage,
      language: appLanguage,
    }));

    if (compensationPending) {
      return compensationPendingResponse(platform, guestRemaining, creditReservation);
    }
    if (fetchFailure) {
      // The app translates by `code`; `message` is for builds that don't know the code yet.
      const { code, message } = fetchFailure;
      return jsonResponse(
        {
          status: 'failed' as ExtractionStatus,
          platform,
          code,
          message,
          guest_extracts_remaining: guestRemaining,
        },
        errorMessage.includes('Too many requests') ? 429 : 502,
      );
    }

    return jsonResponse(
      {
        status: 'failed' as ExtractionStatus,
        platform,
        code: 'try_again',
        message:
          platform === 'web'
            ? 'Something went wrong while reading this page. Please try again.'
            : platform === 'pinterest'
            ? 'Something went wrong while reading this pin. Please try again.'
            : platform === 'text'
            ? 'Something went wrong while reading this message. Please try again.'
            : 'Something went wrong while reading the video. Please try again.',
        guest_extracts_remaining: guestRemaining,
      },
      500,
    );
  } finally {
    // An import that ended before the ladder (turned away, out of credits, an error) never used its clip.
    void pendingVideo.then((clip) => clip?.discard());
  }
}

async function compensateSignedInExtract(
  admin: Db,
  userId: string,
  reservation: CreditReservation,
  reason: string,
  afterFinalizeFailure = false,
): Promise<boolean> {
  // A replay rides on a credit that already bought this recipe: there is nothing to give back.
  if (reservation.replayed) return true;
  const result = afterFinalizeFailure
    ? await refundSignedInExtractAfterFinalizeFailure(
        admin,
        userId,
        reservation.reservationId,
      )
    : await refundSignedInExtract(
        admin,
        userId,
        reservation.reservationId,
        reason,
      );
  if (result.confirmed) return true;

  const queued = await markSignedInExtractCompensationPending(
    admin,
    userId,
    reservation.reservationId,
    reason,
    result.error,
    { afterFinalizeFailure },
  );
  console.error('[extract-recipe] signed-in compensation pending', {
    reservationId: reservation.reservationId,
    reason,
    queued,
    error: result.error,
  });
  return false;
}

async function compensateGuestExtraction(
  admin: Db,
  installId: string,
  reservation: GuestExtractionReservation,
  reason: string,
): Promise<boolean> {
  const result = await refundGuestExtraction(
    admin,
    installId,
    reservation.reservationId,
    reason,
  );
  if (result.confirmed) return true;

  const queued = await markGuestExtractionCompensationPending(
    admin,
    installId,
    reservation.reservationId,
    reason,
    result.error,
  );
  console.error('[extract-recipe] guest compensation pending', {
    reservationId: reservation.reservationId,
    reason,
    queued,
    error: result.error,
  });
  return false;
}

async function logExtractGate(
  admin: Db,
  opts: {
    decision: ExtractGateDecision;
    userId: string;
    platform: InputPlatform;
    requestId: string;
    skipText: boolean;
    forceExtract: boolean;
  },
): Promise<void> {
  const { decision, userId, platform, requestId, skipText, forceExtract } = opts;
  await logUsageEvent(admin, {
    userId,
    action: 'extract_gate',
    platform,
    status: decision.ok ? (decision.confident ? decision.route : 'low_confidence') : 'error',
    pricedCall: decision.ok
      ? { model: decision.model, costUsd: decision.costUsd, promptTokens: decision.inputTokens }
      : undefined,
    tokensCharged: 0,
    durationMs: decision.ms,
    errorMessage: decision.ok ? null : decision.error.slice(0, 500),
    metadata: {
      request_id: requestId,
      ...(decision.ok
        ? {
            route: decision.route,
            confidence: decision.confidence,
            probabilities: decision.probabilities,
            applied: decision.confident,
          }
        : { applied: false }),
      skipped_text: skipText,
      force_extract: forceExtract,
    },
  });
}

/** Ties the extract row to its gate row, so misroutes show up next to the outcome. */
function extractRouteMetadata(
  gate: Promise<ExtractGateDecision> | null,
  route: ExtractRoute | null,
  requestId: string,
): Record<string, unknown> {
  return gate ? { request_id: requestId, extract_route: route } : {};
}

/**
 * Marks an import the food check called a plated dish that was read anyway because it has a video
 * (stopsAtLooksLikeDish), so how often those find a recipe can be counted.
 */
function dishVideoMetadata(gateKind: string, forceExtract: boolean): Record<string, unknown> {
  return gateKind === 'plated_dish' && !forceExtract ? { read_dish_video: true } : {};
}

/** PIN-62: what a video import cost us depends on its length and whether we had to download it. */
function videoMetadata(durationSeconds: number | undefined, videoDownloaded: boolean): Record<string, unknown> {
  return {
    video_duration_seconds:
      typeof durationSeconds === 'number' && Number.isFinite(durationSeconds) ? Math.round(durationSeconds) : null,
    video_downloaded: videoDownloaded,
  };
}

/** A PDF import's size and how it was read, for ai_usage_events (the recipe itself says `photo`). */
function pdfMetadata(pdf: DecodedPdf | null, text: PdfText | null, route: PdfRoute | null): Record<string, unknown> {
  if (!pdf) return {};
  return {
    input: 'pdf',
    pdf_bytes: pdf.bytes.length,
    pdf_pages: text?.pageCount ?? null,
    pdf_scanned_pages: text ? scannedPageCount(text) : null,
    pdf_route: route,
  };
}

function compensationMetadata(
  signedIn: CreditReservation | null,
  guest: GuestExtractionReservation | null,
  pending: boolean,
): Record<string, unknown> {
  if (!pending) return {};
  return {
    compensation_pending: true,
    reservation_id: signedIn?.reservationId ?? guest?.reservationId ?? null,
    reservation_kind: signedIn ? 'signed_in' : 'guest',
  };
}

function compensationPendingResponse(
  platform: InputPlatform,
  guestRemaining: number | null,
  signedInReservation: CreditReservation | null,
): Response {
  return jsonResponse(
    {
      status: 'failed' as ExtractionStatus,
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

/** Buckets a model result into full/failed/partial per the ADR 004 rules. */
function classify(r: LlmRecipe): {
  status: Exclude<ExtractionStatus, 'coming_soon'>;
  missingFields: string[];
} {
  return classifyLlmRecipe(r);
}

function quotaBlockMessage(code: string): string {
  return code === 'insufficient_credits' ? 'insufficient_credits' : 'metering_error';
}

/** The link is already in the user's library: return that recipe, charge nothing. */
async function savedRecipeResponse(opts: {
  admin: Db;
  existing: Record<string, unknown>;
  platform: Platform;
  userId: string;
  started: number;
}): Promise<Response> {
  const { admin, existing, platform, userId, started } = opts;
  await logUsageEvent(admin, {
    userId,
    action: 'extract',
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

async function recipeCardHitResponse(opts: {
  admin: Db;
  card: Record<string, unknown>;
  platform: Platform;
  userId: string | null;
  started: number;
}): Promise<Response> {
  const { admin, card, platform, userId, started } = opts;
  const cardId = typeof card.id === 'string' ? card.id : null;
  if (cardId) {
    void touchRecipeCardHit(admin, cardId);
  }

  await logUsageEvent(admin, {
    userId,
    action: 'extract',
    platform,
    status: 'cached',
    tokensCharged: 0,
    durationMs: Date.now() - started,
    metadata: { from_hub: true },
  });

  const quota = userId ? await canStartExtract(admin, userId) : null;
  return jsonResponse({
    status: typeof card.extraction_status === 'string' ? card.extraction_status : 'full',
    platform,
    recipe: fitRecipeToLimits(hubCardToExtractRecipe(card)),
    from_hub: true,
    tokens_charged: 0,
    ...quotaFields(quota?.snapshot ?? null),
  });
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function hasTextSources(meta: PlatformMeta): boolean {
  return (
    Boolean(meta.description?.trim()) ||
    meta.topComments.length > 0 ||
    Boolean(meta.captions?.trim())
  );
}

async function reserveExtractCredits(opts: {
  admin: Db;
  userId: string | null;
  guestInstallId: string | null;
  requestId: string;
  scope: string;
  platform: InputPlatform;
  started: number;
}): Promise<{
  creditReservation: CreditReservation | null;
  guestReservation: GuestExtractionReservation | null;
  guestRemaining: number | null;
  response?: Response;
}> {
  const { admin, userId, guestInstallId, requestId, scope, platform, started } = opts;
  if (userId) {
    const reserved = await reserveSignedInExtract(admin, userId, requestId, {
      scope,
      replayWindowMs: CREDIT_REPLAY_WINDOW_MS,
    });
    if (!reserved.ok) {
      const code = reserved.code;
      await logUsageEvent(admin, {
        userId,
        action: 'extract',
        platform,
        status: code,
        tokensCharged: 0,
        durationMs: Date.now() - started,
        metadata: { request_id: requestId, ...quotaFields(reserved.snapshot) },
      });
      return {
        creditReservation: null,
        guestReservation: null,
        guestRemaining: null,
        response: jsonResponse(
          {
            status: 'failed' as ExtractionStatus,
            platform,
            code,
            message: quotaBlockMessage(code),
            ...quotaFields(reserved.snapshot),
          },
          code === 'metering_error' ? 500 : 402,
        ),
      };
    }
    return {
      creditReservation: reserved.reservation,
      guestReservation: null,
      guestRemaining: null,
    };
  }

  if (!guestInstallId) {
    return {
      creditReservation: null,
      guestReservation: null,
      guestRemaining: null,
      response: jsonResponse(
        {
          status: 'failed' as ExtractionStatus,
          platform,
          code: 'guest_id_required',
          message: 'Sign up to extract recipes, or update the app to continue as a guest.',
        },
        401,
      ),
    };
  }

  const reserved = await reserveGuestExtraction(admin, guestInstallId, requestId);
  if ('error' in reserved) {
    return {
      creditReservation: null,
      guestReservation: null,
      guestRemaining: null,
      response: jsonResponse(
        {
          status: 'failed' as ExtractionStatus,
          platform,
          code: 'metering_error',
          message: 'Could not verify your free extraction allowance. Please try again.',
        },
        500,
      ),
    };
  }
  if ('blocked' in reserved) {
    await logUsageEvent(admin, {
      guestInstallId,
      action: 'extract',
      platform,
      status: 'guest_limit',
      tokensCharged: 0,
      durationMs: Date.now() - started,
    });
    return {
      creditReservation: null,
      guestReservation: null,
      guestRemaining: 0,
      response: jsonResponse(
        {
          status: 'failed' as ExtractionStatus,
          platform,
          code: 'guest_limit',
          message: `You've used your ${GUEST_EXTRACT_LIMIT} free recipe extractions. Sign up to keep going.`,
          guest_extracts_remaining: 0,
        },
        429,
      ),
    };
  }
  return {
    creditReservation: null,
    guestReservation: reserved.reservation,
    guestRemaining: reserved.reservation.remaining,
  };
}

function safeHost(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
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

/**
 * The words of the recipe as the answer will have them (title, ingredients, steps, cut to the limits), for the
 * translation made before the rest of the answer is ready (PIN-252).
 */
function recipeWords(llmRecipe: LlmRecipe, ingredients: LlmRecipe['ingredients'], sourceLanguage: string) {
  return {
    ...fitRecipeToLimits({ title: llmRecipe.title, ingredients, instructions: llmRecipe.instructions }),
    source_language: sourceLanguage,
  };
}

function normalizeLanguageCode(value: string | null | undefined): string {
  const normalized = value?.trim().toLowerCase().split(/[-_]/)[0];
  return normalized && /^[a-z]{2}$/.test(normalized) ? normalized : 'en';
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
    // A web page's image is copied too, so its site can't swap the picture later (PIN-153).
    const hosted = await persistSocialThumbnail({
      sourceUrl: meta.thumbnailUrl,
      alternates: meta.thumbnailCandidates,
      platform,
      contentId,
    });
    // Prefer our own copy. The user's recipe falls back to the source's link so it still has a
    // chance of a picture; the public Hub card only ever takes our copy (publishRecipeCard).
    return hosted ?? meta.thumbnailUrl;
  }

  return meta.thumbnailUrl ?? null;
}
