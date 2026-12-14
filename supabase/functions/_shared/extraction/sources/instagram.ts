import { FetchError } from '../../core/errors.ts';
import {
  detectPlatform,
  extractInstagramId,
  instagramFetchUrlCandidates,
  isInstagramShareLink,
  sanitizeInstagramUrl,
} from '../platform.ts';
import { EMPTY_PLATFORM_META, type PlatformMeta, type PostComment } from '../platformMeta.ts';
import { type ImageCandidate, rankImageCandidates, readDimension } from '../imageSize.ts';
import { isScrapeCreatorsTimeout, scrapeCreatorsGet } from './scrapecreators.ts';
import { parseDurationMilliseconds, parseDurationSeconds, wantsSmallestVideo } from '../videoLimits.ts';

const MAX_COMMENTS = 10;
const SHARE_LINK_TIMEOUT_MS = 5_000;
/** instagram.com → www.instagram.com → the post, plus one to spare. */
const MAX_SHARE_LINK_HOPS = 3;

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Follows an Instagram share link (`/share/...`) to the reel or post it points at, and returns that
 * post's clean URL. Instagram answers with plain redirects and needs no sign-in.
 *
 * Never throws: a link that can't be resolved (an unknown code, a profile, a login page) comes back
 * unchanged, and the caller says it isn't a post.
 */
export async function resolveInstagramShareLink(
  url: string,
  fetchImpl: FetchLike = fetch,
): Promise<string> {
  if (!isInstagramShareLink(url)) return url;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SHARE_LINK_TIMEOUT_MS);
  try {
    let current = url;
    for (let hop = 0; hop < MAX_SHARE_LINK_HOPS; hop++) {
      const res = await fetchImpl(current, { redirect: 'manual', signal: controller.signal });
      await res.body?.cancel();
      const location = res.headers.get('location');
      const target = res.status >= 300 && res.status < 400 && location
        ? new URL(location, current).toString()
        : null;
      if (target && detectPlatform(target) === 'instagram') {
        if (extractInstagramId(target)) return sanitizeInstagramUrl(target);
        if (isInstagramShareLink(target)) {
          current = target;
          continue;
        }
      }
      console.warn('[instagram] share link not resolved', {
        status: res.status,
        // The path only: the query can carry the sharer's id.
        target: target ? new URL(target).origin + new URL(target).pathname : null,
      });
      return url;
    }
    return url;
  } catch (err) {
    console.warn('[instagram] share link not resolved', {
      error: err instanceof Error ? err.message : String(err),
    });
    return url;
  } finally {
    clearTimeout(timeout);
  }
}

/** True when the model provider cannot fetch the URL directly (Instagram CDN blocks hotlinking). */
export function isInstagramCdnUrl(url: string): boolean {
  return /cdninstagram|fbcdn\.net|scontent/i.test(url);
}

/**
 * Re-fetches the post with download_media so ScrapeCreators returns a hosted MP4
 * URL the video model can read. Only called when the text ladder fails and video is needed.
 */
export async function resolveInstagramVideoForModel(postUrl: string): Promise<string | undefined> {
  const fetchUrl = sanitizeInstagramUrl(postUrl);
  console.log('[instagram] download_media start', { fetchUrl });
  const started = Date.now();

  const response = await scrapeCreatorsGet<Record<string, unknown>>('/v1/instagram/post', {
    url: fetchUrl,
    download_media: 'true',
  });

  assertInstagramResponseOk(response, fetchUrl);

  const media = unwrapInstagramMedia(response);
  if (!media) {
    console.log('[instagram] download_media — no media in response', {
      ms: Date.now() - started,
      responseKeys: Object.keys(response),
    });
    return undefined;
  }

  const hosted = extractInstagramVideoUrl(media);
  if (hosted && !isInstagramCdnUrl(hosted)) {
    console.log('[instagram] download_media got hosted url', {
      ms: Date.now() - started,
      host: safeHost(hosted),
    });
    return hosted;
  }

  const data = response.data;
  if (data && typeof data === 'object') {
    const dataVideo = readString(data as Record<string, unknown>, 'video_url');
    if (dataVideo && !isInstagramCdnUrl(dataVideo)) {
      console.log('[instagram] download_media got hosted url from data', {
        ms: Date.now() - started,
        host: safeHost(dataVideo),
      });
      return dataVideo;
    }
  }

  console.log('[instagram] download_media — still CDN or missing', {
    ms: Date.now() - started,
    mediaVideoHost: hosted ? safeHost(hosted) : null,
    isCdn: hosted ? isInstagramCdnUrl(hosted) : null,
  });
  return undefined;
}

/** Fetches Instagram reel/post metadata via ScrapeCreators for the content ladder. */
export async function fetchInstagramMeta(url: string): Promise<PlatformMeta> {
  const shortcode = extractInstagramId(url);
  if (!shortcode) {
    throw new FetchError('instagram.ts: fetchInstagramMeta', 'Invalid Instagram URL', { url });
  }

  console.log('[instagram] fetchMeta start', { url, shortcode });
  const { media, fetchUrl, response } = await fetchInstagramMediaWithFallback(url);
  const ownerUsername = readString(media.owner, 'username');
  const ownerId = readString(media.owner, 'id');
  const topComments = extractInstagramComments(media, ownerUsername, ownerId);

  const thumbnailCandidates = extractInstagramThumbnails(media);
  let thumbnailUrl: string | undefined = thumbnailCandidates[0];
  if (!thumbnailUrl) {
    thumbnailUrl = await fetchInstagramOembedThumbnail(fetchUrl);
  }

  const description = extractInstagramCaption(media);
  const durationSeconds = extractInstagramDurationSeconds(media, response);
  const videoUrl = extractInstagramVideoUrl(media, durationSeconds);
  // A photo post (one picture or a carousel) has nothing to watch: its pictures are read instead (slides.ts).
  const slideUrls = videoUrl ? [] : extractInstagramSlides(media);
  console.log('[instagram] fetchMeta done', {
    fetchUrl,
    ownerUsername,
    descriptionLen: description?.length ?? 0,
    comments: topComments.length,
    hasThumbnail: Boolean(thumbnailUrl),
    hasVideoUrl: Boolean(videoUrl),
    videoHost: videoUrl ? safeHost(videoUrl) : null,
    isCdnVideo: videoUrl ? isInstagramCdnUrl(videoUrl) : null,
    durationSeconds: durationSeconds ?? null,
    slides: slideUrls.length,
  });

  return {
    description,
    thumbnailUrl,
    thumbnailCandidates,
    captions: undefined,
    topComments,
    videoUrl,
    ...(slideUrls.length > 0 ? { slideUrls } : {}),
    durationSeconds,
    contentId: readString(media, 'shortcode') ?? readString(media, 'code') ?? shortcode,
    ...(hasInstagramAiLabel(media) ? { aiLabel: 'instagram' as const } : {}),
  };
}

/** Whether Instagram shows its AI label on the post: `ai_label_info` is an object then, and null otherwise. */
export function hasInstagramAiLabel(media: Record<string, unknown>): boolean {
  const label = media.ai_label_info;
  return Boolean(label) && typeof label === 'object';
}

export async function fetchInstagramMediaWithFallback(
  url: string,
): Promise<{ media: Record<string, unknown>; fetchUrl: string; response: Record<string, unknown> }> {
  const candidates = instagramFetchUrlCandidates(url);
  let lastError: FetchError | undefined;

  console.log('[instagram] fetch candidates', { candidates });
  for (const fetchUrl of candidates) {
    try {
      console.log('[instagram] scrapeCreators GET', { fetchUrl });
      const started = Date.now();
      const response = await getInstagramPostRetryingTimeout(fetchUrl);

      assertInstagramResponseOk(response, fetchUrl);

      const media = unwrapInstagramMedia(response);
      console.log('[instagram] scrapeCreators response', {
        fetchUrl,
        ms: Date.now() - started,
        responseKeys: Object.keys(response),
        unwrapped: Boolean(media),
        mediaKeys: media ? Object.keys(media).slice(0, 20) : [],
      });
      if (media) {
        return { media, fetchUrl: sanitizeInstagramUrl(fetchUrl), response };
      }

      lastError = new FetchError('instagram.ts: fetchInstagramMeta', 'Instagram post not found', {
        url: fetchUrl,
        responseKeys: Object.keys(response),
      });
    } catch (err) {
      console.error('[instagram] scrapeCreators error', {
        fetchUrl,
        error: err instanceof Error ? err.message : String(err),
      });
      if (err instanceof FetchError) {
        lastError = err;
        if (!shouldRetryInstagramFetch(err)) throw err;
        continue;
      }
      throw err;
    }
  }

  throw (
    lastError ??
    new FetchError('instagram.ts: fetchInstagramMeta', 'Instagram post not found', {
      url: sanitizeInstagramUrl(url),
    })
  );
}

/**
 * Most posts answer in 3-7 s, but some take longer every time: an older reel took 18-19 s on each try
 * (Dec 2026), so a 15 s limit failed it twice. The first try waits 30 s.
 */
export const INSTAGRAM_POST_TIMEOUT_MS = 30_000;
/**
 * ScrapeCreators sometimes stalls on a post it answers quickly a moment later, so a timeout gets one
 * shorter try before the user sees an error. At most 45 s in all, well inside extract-recipe's deadline.
 */
export const INSTAGRAM_POST_RETRY_TIMEOUT_MS = 15_000;

async function getInstagramPostRetryingTimeout(fetchUrl: string): Promise<Record<string, unknown>> {
  try {
    return await scrapeCreatorsGet<Record<string, unknown>>('/v1/instagram/post', { url: fetchUrl }, {
      timeoutMs: INSTAGRAM_POST_TIMEOUT_MS,
    });
  } catch (err) {
    if (!isScrapeCreatorsTimeout(err)) throw err;
    console.warn('[instagram] scrapeCreators timed out, retrying once', { fetchUrl });
    return await scrapeCreatorsGet<Record<string, unknown>>('/v1/instagram/post', { url: fetchUrl }, {
      timeoutMs: INSTAGRAM_POST_RETRY_TIMEOUT_MS,
    });
  }
}

function shouldRetryInstagramFetch(err: FetchError): boolean {
  const message = err.message.toLowerCase();
  return (
    message.includes('not found') ||
    message.includes('not publicly accessible') ||
    message.includes('private')
  );
}

/** Exported for unit tests — mirrors ScrapeCreators post/reel JSON shapes. */
export function unwrapInstagramMedia(response: Record<string, unknown>): Record<string, unknown> | null {
  if (response.xdt_shortcode_media && typeof response.xdt_shortcode_media === 'object') {
    return response.xdt_shortcode_media as Record<string, unknown>;
  }

  const data = response.data;
  if (data && typeof data === 'object') {
    const dataRecord = data as Record<string, unknown>;

    for (const key of ['xdt_shortcode_media', 'shortcode_media', 'media'] as const) {
      const nested = dataRecord[key];
      if (nested && typeof nested === 'object') {
        return nested as Record<string, unknown>;
      }
    }

    if (hasInstagramMediaFields(dataRecord)) {
      return dataRecord;
    }
  }

  if (hasInstagramMediaFields(response)) {
    return response;
  }

  return null;
}

function hasInstagramMediaFields(record: Record<string, unknown>): boolean {
  return Boolean(
    record.shortcode ||
      record.owner ||
      record.video_url ||
      record.edge_media_to_caption ||
      record.display_url ||
      record.caption,
  );
}

function assertInstagramResponseOk(response: Record<string, unknown>, url: string): void {
  const status = response.status;
  if (status === 'fail' || status === 'error') {
    const message =
      (typeof response.message === 'string' && response.message) ||
      'Instagram post is not publicly accessible';
    throw new FetchError('instagram.ts: fetchInstagramMeta', message, { url, status });
  }
}

function extractInstagramCaption(media: Record<string, unknown>): string | undefined {
  const direct = readString(media, 'caption');
  if (direct) return direct;

  const captionEdges = readPath<Array<{ node?: { text?: string } }>>(
    media,
    'edge_media_to_caption',
    'edges',
  );
  const fromEdge = captionEdges?.[0]?.node?.text?.trim();
  return fromEdge || undefined;
}

/**
 * The post's pictures, best first. `thumbnail_src` is a 640 square crop of the cover and
 * `display_resources` starts with its smallest copy; we used to take those first (PIN-176).
 */
export function extractInstagramThumbnails(media: Record<string, unknown>): string[] {
  const candidates: ImageCandidate[] = [];
  const sized = (list: unknown, urlKey: string, widthKey: string, heightKey: string) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const record = item as Record<string, unknown>;
      const url = record[urlKey];
      if (typeof url !== 'string' || !url.trim()) continue;
      candidates.push({ url, width: readDimension(record[widthKey]), height: readDimension(record[heightKey]) });
    }
  };

  sized(media.display_resources, 'src', 'config_width', 'config_height');
  sized(readPath<unknown>(media, 'image_versions2', 'candidates'), 'url', 'width', 'height');
  for (const key of ['display_url', 'thumbnail_url', 'image_url', 'thumbnail', 'thumbnail_src']) {
    const url = readString(media, key);
    if (url) candidates.push({ url });
  }

  const sidecar = readPath<Array<{ node?: { display_url?: string; thumbnail_src?: string } }>>(
    media,
    'edge_sidecar_to_children',
    'edges',
  );
  const first = sidecar?.[0]?.node;
  if (first?.display_url) candidates.push({ url: first.display_url });
  if (first?.thumbnail_src) candidates.push({ url: first.thumbnail_src });

  return rankImageCandidates(candidates);
}

/**
 * A photo post's pictures in order: every picture of a carousel (its videos left out), or the one picture of a
 * single-photo post. A video post has none. Reads the GraphQL shape (`edge_sidecar_to_children`) and the v1 shape
 * (`carousel_media`, `image_versions2`).
 */
export function extractInstagramSlides(media: Record<string, unknown>): string[] {
  const items = instagramCarouselItems(media);
  if (items.length > 0) {
    return items
      .filter((item) => !isInstagramVideoItem(item))
      .map(instagramPicture)
      .filter((url): url is string => Boolean(url));
  }
  if (isInstagramVideoItem(media)) return [];
  const picture = instagramPicture(media);
  return picture ? [picture] : [];
}

function instagramCarouselItems(media: Record<string, unknown>): Record<string, unknown>[] {
  const edges = readPath<unknown[]>(media, 'edge_sidecar_to_children', 'edges');
  const list = Array.isArray(edges) ? edges : Array.isArray(media.carousel_media) ? media.carousel_media : [];
  return list
    .map((item) => {
      if (!item || typeof item !== 'object') return undefined;
      const record = item as Record<string, unknown>;
      const inner = record.node ?? record.media;
      return inner && typeof inner === 'object' ? (inner as Record<string, unknown>) : record;
    })
    .filter((item): item is Record<string, unknown> => Boolean(item));
}

function isInstagramVideoItem(item: Record<string, unknown>): boolean {
  return (
    item.is_video === true ||
    item.media_type === 2 ||
    Boolean(readString(item, 'video_url')) ||
    (Array.isArray(item.video_versions) && item.video_versions.length > 0) ||
    String(item.__typename ?? '').includes('Video')
  );
}

/** One picture's largest version. */
function instagramPicture(item: Record<string, unknown>): string | undefined {
  const display = readString(item, 'display_url');
  if (display) return display;
  const candidates = readPath<unknown[]>(item, 'image_versions2', 'candidates');
  if (Array.isArray(candidates)) {
    let best: { url: string; width: number } | undefined;
    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== 'object') continue;
      const { url, width } = candidate as { url?: unknown; width?: unknown };
      if (typeof url !== 'string' || !url) continue;
      const w = typeof width === 'number' ? width : 0;
      if (!best || w > best.width) best = { url, width: w };
    }
    if (best) return best.url;
  }
  return readString(item, 'thumbnail_src');
}

/** Public oEmbed fallback when ScrapeCreators omits image fields. */
async function fetchInstagramOembedThumbnail(url: string): Promise<string | undefined> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);

  try {
    const res = await fetch(
      `https://api.instagram.com/oembed?url=${encodeURIComponent(url)}`,
      {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      },
    );
    if (!res.ok) return undefined;

    const data = (await res.json()) as { thumbnail_url?: string };
    return data.thumbnail_url?.trim() || undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timeout);
  }
}

function extractInstagramDurationSeconds(
  media: Record<string, unknown>,
  envelope?: Record<string, unknown>,
): number | undefined {
  const secondCandidates = [
    media.video_duration,
    media.duration,
    readPath<number>(media, 'video', 'video_duration'),
    readPath<number>(media, 'video', 'duration'),
    readPath<number>(media, 'clips_metadata', 'original_sound_info', 'duration'),
  ];
  for (const candidate of secondCandidates) {
    const normalized = parseDurationSeconds(candidate);
    if (normalized != null) return normalized;
  }

  const millisecondCandidates = [
    readPath<number>(media, 'clips_metadata', 'original_sound_info', 'duration_in_ms'),
    readPath<number>(media, 'video', 'duration_in_ms'),
    readPath<number>(media, 'video', 'playable_duration_in_ms'),
    readPath<number>(media, 'video', 'duration_ms'),
  ];
  for (const candidate of millisecondCandidates) {
    const normalized = parseDurationMilliseconds(candidate);
    if (normalized != null) return normalized;
  }

  const carousel =
    readPath<Array<{ media?: Record<string, unknown> }>>(media, 'edge_sidecar_to_children', 'edges') ??
    readPath<Array<{ node?: Record<string, unknown> }>>(media, 'carousel_media') ??
    [];
  let maxDuration: number | undefined;
  for (const item of carousel) {
    const node =
      item && typeof item === 'object' && 'media' in item && item.media
        ? item.media
        : item && typeof item === 'object' && 'node' in item
          ? (item.node as Record<string, unknown> | undefined)
          : undefined;
    if (!node || typeof node !== 'object') continue;
    const duration = extractInstagramDurationSeconds(node as Record<string, unknown>);
    if (duration != null && (maxDuration == null || duration > maxDuration)) {
      maxDuration = duration;
    }
  }
  if (maxDuration != null) return maxDuration;

  if (envelope) {
    return extractInstagramDurationFromEnvelope(envelope);
  }

  return undefined;
}

function extractInstagramDurationFromEnvelope(
  envelope: Record<string, unknown>,
): number | undefined {
  const roots: Record<string, unknown>[] = [envelope];
  const data = envelope.data;
  if (data && typeof data === 'object') {
    roots.push(data as Record<string, unknown>);
  }

  for (const root of roots) {
    const direct =
      parseDurationSeconds(root.video_duration) ??
      parseDurationSeconds(root.duration) ??
      parseDurationMilliseconds(root.duration_ms) ??
      parseDurationMilliseconds(root.video_duration_ms);
    if (direct != null) return direct;
  }

  return undefined;
}

/** The URL of the lowest-resolution entry in `video_versions`, if any. */
export function pickSmallestInstagramVideo(versions: unknown): string | undefined {
  if (!Array.isArray(versions)) return undefined;
  let best: { url: string; pixels: number } | undefined;
  for (const version of versions) {
    if (!version || typeof version !== 'object') continue;
    const { url, width, height } = version as { url?: unknown; width?: unknown; height?: unknown };
    if (typeof url !== 'string' || !url) continue;
    const pixels =
      typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0
        ? width * height
        : Number.POSITIVE_INFINITY;
    if (!best || pixels < best.pixels) best = { url, pixels };
  }
  return best?.url;
}

export function extractInstagramVideoUrl(
  media: Record<string, unknown>,
  durationSeconds?: number,
): string | undefined {
  // Long videos: the smallest quality, so more of them fit under the inline video cap.
  if (wantsSmallestVideo(durationSeconds)) {
    const smallest = pickSmallestInstagramVideo(media.video_versions);
    if (smallest) return smallest;
  }

  const direct = readString(media, 'video_url');
  if (direct) return direct;

  const versions = media.video_versions;
  if (Array.isArray(versions) && versions.length > 0) {
    const first = versions[0];
    if (first && typeof first === 'object' && typeof (first as { url?: string }).url === 'string') {
      return (first as { url: string }).url;
    }
  }

  return undefined;
}

function extractInstagramComments(
  media: Record<string, unknown>,
  ownerUsername?: string,
  ownerId?: string,
): PostComment[] {
  const edges =
    readPath<Array<{ node?: InstagramCommentNode }>>(media, 'edge_media_to_parent_comment', 'edges') ??
    readPath<Array<{ node?: InstagramCommentNode }>>(media, 'edge_media_preview_comment', 'edges') ??
    readPath<Array<{ node?: InstagramCommentNode }>>(media, 'comments', 'edges') ??
    [];

  return edges
    .slice(0, MAX_COMMENTS)
    .map(({ node }) => {
      const text = node?.text?.trim() ?? '';
      const author = node?.owner?.username;
      const authorId = node?.owner?.id;
      const isCreator =
        Boolean(ownerUsername && author && author.toLowerCase() === ownerUsername.toLowerCase()) ||
        Boolean(ownerId && authorId && authorId === ownerId);
      return { text, isCreator };
    })
    .filter((comment) => comment.text.length > 0);
}

interface InstagramCommentNode {
  text?: string;
  owner?: { username?: string; id?: string };
}

function readString(value: unknown, key: string): string | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const field = (value as Record<string, unknown>)[key];
  return typeof field === 'string' && field.trim() ? field.trim() : undefined;
}

function readPath<T>(obj: Record<string, unknown>, ...keys: string[]): T | undefined {
  let current: unknown = obj;
  for (const key of keys) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current as T | undefined;
}

function safeHost(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

export { EMPTY_PLATFORM_META };
