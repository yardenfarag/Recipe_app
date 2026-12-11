/**
 * Turns a platform video URL into an LLM part OpenRouter can use.
 *
 * OpenRouter only forwards video *URLs* to providers that fetch them, and on
 * Google AI Studio that means YouTube links only. Instagram, TikTok and Facebook
 * clips are downloaded here and sent inline as base64 (ADR 015). Instagram's CDN
 * answers a plain browser-style fetch, so the paid ScrapeCreators hosted copy
 * is only a fallback.
 */

import { isInstagramCdnUrl, resolveInstagramVideoForModel } from './sources/instagram.ts';
import type { LlmPart } from '../llm/llmClient.ts';
import type { Platform } from './platform.ts';
import { readBodyCapped, safeFetch } from '../core/safeFetch.ts';
import { hasWatchableVideo } from './videoLimits.ts';
import { estimateClipBytes, videoMemory, type VideoMemoryLease } from './videoMemory.ts';

/**
 * Inline video cap. It was 20 MB (Gemini's limit on its own API) until Dec 2026, and Instagram has no smaller
 * quality to fall back to, so Reels of about 80 s and longer (22 to 36 MB) skipped the video step and failed with
 * "No recipe found". Through OpenRouter, Muse Ember and Gemini 3.5 Flash both read a 35.8 MB clip inline. Qwen,
 * the last fallback, still rejects ~16 MB clips with 413. The clip is held as bytes, base64 and a JSON body at
 * once, so the cap also keeps a call well inside the Edge Function's 256 MB.
 */
export const MAX_INLINE_VIDEO_BYTES = 40_000_000;
const DOWNLOAD_TIMEOUT_MS = 25_000;
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

export type VideoSkipReason =
  | 'no_url'
  | 'instagram_unavailable'
  | 'download_failed'
  | 'too_large'
  | 'not_video'
  /** No room in the worker's video budget before the deadline (videoMemory.ts). */
  | 'busy';

export type ResolvedVideoPart =
  | {
    part: LlmPart;
    usedInstagramVideoDownload: boolean;
    bytes: number | null;
    /** Holds the clip's room in the worker's budget: release it once the model call has ended. */
    lease: VideoMemoryLease | null;
  }
  | { part: null; usedInstagramVideoDownload: boolean; reason: VideoSkipReason };

/** One download: the clip as an inline part with its room in the worker's budget, or why there is none. */
export type DownloadedVideo =
  | { part: LlmPart; bytes: number; lease: VideoMemoryLease }
  | { part: null; reason: VideoSkipReason };

/** Options for a download that waits for room in the worker's video budget (videoMemory.ts). */
export type VideoBudgetOptions = {
  /** The video's length, for the size reserved before the download. */
  durationSeconds?: number | null;
  /** Give up waiting for room at this time (ms since epoch). */
  waitUntil?: number;
};

export function isYouTubeUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'youtu.be' || host.endsWith('youtube.com');
  } catch {
    return false;
  }
}

function refererFor(platform: Platform): string | undefined {
  if (platform === 'tiktok') return 'https://www.tiktok.com/';
  if (platform === 'instagram') return 'https://www.instagram.com/';
  if (platform === 'facebook') return 'https://www.facebook.com/';
  return undefined;
}

function safeHost(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/**
 * Downloads a clip and returns it as an inline video part, or null with the reason. The clip's room in the
 * worker's video budget is reserved first; on success the caller owns the lease and must release it.
 */
export async function downloadVideoAsPart(
  url: string,
  options: {
    referer?: string;
    maxBytes?: number;
    /** Stops the download when the clip turns out not to be needed (a prefetch, see prefetchVideo). */
    signal?: AbortSignal;
  } & VideoBudgetOptions = {},
): Promise<DownloadedVideo> {
  const maxBytes = options.maxBytes ?? MAX_INLINE_VIDEO_BYTES;
  const lease = await videoMemory.reserve(estimateClipBytes(options.durationSeconds, maxBytes), options.waitUntil);
  if (!lease) return { part: null, reason: 'busy' };
  if (options.signal?.aborted) {
    lease.release();
    return { part: null, reason: 'download_failed' };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
  const stop = () => controller.abort();
  options.signal?.addEventListener('abort', stop, { once: true });
  const started = Date.now();
  let kept = false;
  try {
    const headers: Record<string, string> = { 'User-Agent': USER_AGENT, Accept: 'video/*,*/*;q=0.8' };
    if (options.referer) headers.Referer = options.referer;
    const res = await safeFetch(url, { headers, signal: controller.signal });
    if (!res.ok) {
      console.warn('[video] download HTTP error', { host: safeHost(url), status: res.status });
      return { part: null, reason: 'download_failed' };
    }
    const declared = Number(res.headers.get('content-length') ?? 0);
    if (declared > maxBytes) {
      console.warn('[video] download skipped — too large', { host: safeHost(url), declared, maxBytes });
      return { part: null, reason: 'too_large' };
    }
    const contentType = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    // content-length can be missing or wrong, so stop reading at the cap.
    const bytes = await readBodyCapped(res, maxBytes);
    if (!bytes) {
      console.warn('[video] download too large while reading', { host: safeHost(url), maxBytes });
      return { part: null, reason: 'too_large' };
    }
    if (bytes.byteLength < 1_000) {
      console.warn('[video] download too small to be a video', { host: safeHost(url), bytes: bytes.byteLength });
      return { part: null, reason: 'not_video' };
    }
    const mimeType = contentType.startsWith('video/') ? contentType : 'video/mp4';
    console.log('[video] download ok', {
      host: safeHost(url),
      bytes: bytes.byteLength,
      mimeType,
      ms: Date.now() - started,
    });
    // Raw bytes: llmClient writes their base64 straight into the request body (encodeRequestBody).
    lease.resize(bytes.byteLength);
    kept = true;
    return { part: { videoBytes: bytes, mimeType }, bytes: bytes.byteLength, lease };
  } catch (err) {
    console.warn('[video] download failed', {
      host: safeHost(url),
      ms: Date.now() - started,
      timedOut: err instanceof Error && err.name === 'AbortError',
      error: err instanceof Error ? err.message : String(err),
    });
    return { part: null, reason: 'download_failed' };
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener('abort', stop);
    if (!kept) lease.release();
  }
}

/**
 * A clip on its way before the video step is reached (Dec 2026). The video step used to start its download only
 * once the text call had answered, so every import that needed the video waited for the text first, then for the
 * download, then for the model. The download costs nothing (the platform's own link), so it now starts as soon as
 * the post might need its video, and the video step picks it up.
 *
 * Only this free download runs early. The paid hosted copy of an Instagram clip (resolveVideoPart) still waits for
 * the video step, so nothing is paid for a post the food check then turns away.
 */
export type VideoPrefetch = {
  /** The direct download. Never rejects. */
  download: Promise<DownloadedVideo>;
  startedAt: number;
  /** When the download ended, or null while it runs. */
  finishedAt: () => number | null;
  /**
   * Stops the download and gives the clip's room in the worker's budget back. Call it whenever the import ends,
   * used or not: after the video step it does nothing, as the step has released the clip itself.
   */
  discard: () => void;
};

/**
 * Starts downloading a post's clip ahead of the video step. Null when there is nothing to download: no video, a
 * YouTube link (the model opens it itself) or a video over the length limit (never watched).
 */
export function prefetchVideo(
  input: { platform: Platform; videoUrl?: string; durationSeconds?: number },
  options: { waitUntil?: number } = {},
  download: typeof downloadVideoAsPart = downloadVideoAsPart,
): VideoPrefetch | null {
  const videoUri = input.videoUrl?.trim();
  if (!videoUri || isYouTubeUrl(videoUri) || !hasWatchableVideo(input)) return null;

  const controller = new AbortController();
  const startedAt = Date.now();
  let finishedAt: number | null = null;
  const downloading = download(videoUri, {
    referer: refererFor(input.platform),
    durationSeconds: input.durationSeconds,
    waitUntil: options.waitUntil,
    signal: controller.signal,
  }).then((result) => {
    finishedAt = Date.now();
    return result;
  });
  console.log('[video] download started early', { host: safeHost(videoUri) });
  return {
    download: downloading,
    startedAt,
    finishedAt: () => finishedAt,
    discard: () => {
      controller.abort();
      void downloading.then((result) => (result.part ? result.lease.release() : undefined)).catch(() => {});
    },
  };
}

/**
 * Resolves the video part for the ladder's video rung.
 *
 * - YouTube URLs pass through as a URL part (AI Studio fetches them).
 * - Everything else is downloaded and sent inline. Instagram CDN URLs usually
 *   download fine from the function; when the CDN refuses, a ScrapeCreators-
 *   hosted copy (download_media, ~10 extra credits) is fetched instead.
 */
export async function resolveVideoPart(
  input: {
    platform: Platform;
    sourceUrl: string;
    videoUrl?: string;
    durationSeconds?: number;
  },
  options: {
    waitUntil?: number;
    /** The direct download, when it was started ahead of the video step (prefetchVideo). */
    prefetched?: Promise<DownloadedVideo>;
  } = {},
): Promise<ResolvedVideoPart> {
  const videoUri = input.videoUrl?.trim();
  if (!videoUri) return { part: null, usedInstagramVideoDownload: false, reason: 'no_url' };

  if (isYouTubeUrl(videoUri)) {
    return { part: { fileData: { fileUri: videoUri } }, usedInstagramVideoDownload: false, bytes: null, lease: null };
  }

  const budget = { durationSeconds: input.durationSeconds, waitUntil: options.waitUntil };
  const direct = await (options.prefetched ??
    downloadVideoAsPart(videoUri, { referer: refererFor(input.platform), ...budget }));
  if (direct.part) {
    return { part: direct.part, usedInstagramVideoDownload: false, bytes: direct.bytes, lease: direct.lease };
  }
  if (
    direct.reason === 'too_large' || direct.reason === 'busy' || input.platform !== 'instagram' ||
    !isInstagramCdnUrl(videoUri)
  ) {
    return { part: null, usedInstagramVideoDownload: false, reason: direct.reason };
  }

  // The CDN refused: pay for a hosted copy and try once more.
  const resolveStarted = Date.now();
  let hosted: string | undefined;
  try {
    hosted = await resolveInstagramVideoForModel(input.sourceUrl);
  } catch (err) {
    console.error('[video] hosted Instagram resolve failed', {
      ms: Date.now() - resolveStarted,
      error: err instanceof Error ? err.message : String(err),
    });
    return { part: null, usedInstagramVideoDownload: false, reason: 'instagram_unavailable' };
  }
  console.log('[video] hosted Instagram resolve done', {
    ms: Date.now() - resolveStarted,
    gotHosted: Boolean(hosted),
    hostedHost: hosted ? safeHost(hosted) : null,
  });
  if (!hosted || isInstagramCdnUrl(hosted)) {
    return { part: null, usedInstagramVideoDownload: true, reason: 'instagram_unavailable' };
  }
  const viaHosted = await downloadVideoAsPart(hosted, budget);
  if (!viaHosted.part) {
    return { part: null, usedInstagramVideoDownload: true, reason: viaHosted.reason };
  }
  return { part: viaHosted.part, usedInstagramVideoDownload: true, bytes: viaHosted.bytes, lease: viaHosted.lease };
}
