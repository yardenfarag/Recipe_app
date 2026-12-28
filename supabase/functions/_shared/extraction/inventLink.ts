/**
 * What invent-recipe reads from a link or a photo: the link's checks, its details, its original URL and cover, and
 * the model call that invents the recipe. Moved here unchanged from invent-recipe/index.ts (PIN-34).
 */
import type { LlmUsageSnapshot } from '../llm/pricing.ts';
import { estimateScrapeCredits } from '../llm/pricing.ts';
import { inventRecipeFromImage, inventRecipeWithLadder } from '../recipes/inventRecipe.ts';
import type { ClarificationReply } from './clarifyingQuestions.ts';
import { thumbnailRefererForPlatform } from './contentGate.ts';
import type { JobStatus } from './inventCredit.ts';
import { fetchImageAsBase64, persistSocialThumbnail } from './persistThumbnail.ts';
import type { PageReadEvent } from './pageReader.ts';
import {
  canonicalFacebookUrl,
  canonicalInstagramUrl,
  canonicalPinterestUrl,
  canonicalTikTokUrl,
  canonicalYouTubeWatchUrl,
  type Platform,
  youTubeThumbnail,
} from './platform.ts';
import type { PlatformMeta } from './platformMeta.ts';
import type { LlmRecipe } from './recipeExtraction.ts';
import { fetchFacebookMeta } from './sources/facebook.ts';
import { fetchInstagramMeta } from './sources/instagram.ts';
import { fetchPinterestMeta } from './sources/pinterest.ts';
import { fetchTikTokMeta } from './sources/tiktok.ts';
import { fetchYouTubeMeta } from './sources/youtube.ts';
import { fetchWebRecipeMeta } from './webRecipe.ts';

/** ADR 003: the answer to a link whose platform isn't live yet. */
export function comingSoonBody(platform: Platform): Record<string, unknown> {
  return {
    status: 'coming_soon' as JobStatus,
    platform,
    message:
      platform === 'unknown'
        ? "We couldn't recognize that link. Try a YouTube, Instagram, TikTok, Facebook, Pinterest, or recipe website link."
        : `${capitalize(platform)} support is coming soon — we're starting with YouTube.`,
  };
}

/** The answer to a YouTube, Instagram or Pinterest link with no video, post or pin in it, else null. */
export function invalidLinkBody(platform: Platform, contentId: string | null): Record<string, unknown> | null {
  if (platform === 'youtube' && !contentId) {
    return {
      status: 'failed' as JobStatus,
      platform,
      code: 'invalid_url',
      message: "That doesn't look like a valid YouTube video link.",
    };
  }
  if (platform === 'instagram' && !contentId) {
    return {
      status: 'failed' as JobStatus,
      platform,
      code: 'invalid_url',
      message: "That doesn't look like a valid Instagram reel or post link.",
    };
  }
  if (platform === 'pinterest' && !contentId) {
    return {
      status: 'failed' as JobStatus,
      platform,
      code: 'invalid_url',
      message: "That doesn't look like a Pinterest pin. Open the pin and share it.",
    };
  }
  return null;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function canonicalOriginalUrl(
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

export async function fetchPlatformMeta(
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

export async function resolveThumbnail(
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

/** The post picture of a link whose picture is all there is to read, as base64, or null if there is none. */
export async function fetchPostPicture(
  platform: Platform,
  contentId: string | null,
  meta: PlatformMeta | null,
): Promise<{ base64: string; mimeType: string } | null> {
  const thumbUrl =
    meta?.thumbnailUrl ?? (platform === 'youtube' && contentId ? youTubeThumbnail(contentId) : null);
  if (thumbUrl) {
    const fetched = await fetchImageAsBase64({
      sourceUrl: thumbUrl,
      referer: thumbnailRefererForPlatform(platform),
    });
    if (fetched) return { base64: fetched.base64, mimeType: fetched.mimeType };
  }
  return null;
}

export interface InventedFromSource {
  llmRecipe: LlmRecipe;
  usages: LlmUsageSnapshot[];
  scrapeCredits: number;
  imageUrl: string | null;
  sourceVideoUrl: string | null;
  originalUrl: string | null;
  durationSeconds: number | undefined;
  // `out_of_time` only comes back when a deadline is passed to the ladder, which invent doesn't.
  videoSkippedReason: 'too_long' | 'out_of_time' | undefined;
}

/**
 * Invents the recipe: from the photo (or the post picture) with the photo model, else from the link's text and video
 * with the ladder. Also works out the link's original URL, cover and scrape cost.
 */
export async function inventFromSource(opts: {
  platform: Platform;
  /** PIN-70: a pin that links to a recipe site or a social post is read as that (`readAs`). */
  ladderPlatform: Platform;
  postPictureOnly: boolean;
  url: string;
  contentId: string | null;
  meta: PlatformMeta | null;
  imageBase64: string | null;
  imageMime: string;
  language: string;
  clarificationReply: ClarificationReply | null;
}): Promise<InventedFromSource> {
  const {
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
  } = opts;
  let scrapeCredits = 0;
  let imageUrl: string | null = null;
  let sourceVideoUrl: string | null = null;
  let originalUrl: string | null = null;
  let durationSeconds: number | undefined;
  let usedInstagramVideoDownload = false;
  let videoSkippedReason: 'too_long' | 'out_of_time' | undefined;
  let llmRecipe;
  let usages: LlmUsageSnapshot[] = [];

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
      scrapeCredits = estimateScrapeCredits(ladderPlatform, false) + (meta?.scrapeCredits ?? 0);
      durationSeconds = meta?.durationSeconds;
    }
  } else {
    const ladder = await inventRecipeWithLadder(
      {
        platform: ladderPlatform,
        sourceUrl: meta?.readUrl ?? url,
        videoUrl: ladderPlatform === 'web' ? undefined : meta?.videoUrl,
        durationSeconds: ladderPlatform === 'web' ? undefined : meta?.durationSeconds,
        slideUrls: ladderPlatform === 'web' ? undefined : meta?.slideUrls,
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
    scrapeCredits = estimateScrapeCredits(ladderPlatform, usedInstagramVideoDownload) + (meta?.scrapeCredits ?? 0);
    const resolvedContentId = meta?.contentId ?? contentId;
    imageUrl = await resolveThumbnail(platform, resolvedContentId, meta ?? { topComments: [] });
    sourceVideoUrl = ladderPlatform === 'web' ? meta?.videoUrl ?? null : null;
    originalUrl = canonicalOriginalUrl(platform, resolvedContentId, url, meta?.canonicalUrl);
    durationSeconds = meta?.durationSeconds;
  }

  return { llmRecipe, usages, scrapeCredits, imageUrl, sourceVideoUrl, originalUrl, durationSeconds, videoSkippedReason };
}
