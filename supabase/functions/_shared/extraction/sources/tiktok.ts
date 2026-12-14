import { FetchError } from '../../core/errors.ts';
import { extractTikTokId } from '../platform.ts';
import { EMPTY_PLATFORM_META, type PlatformMeta, type PostComment } from '../platformMeta.ts';
import { extractTikTokThumbnails } from './tiktokThumbnail.ts';
import {
  firstUrlList,
  scrapeCreatorsGet,
  TRANSCRIPT_TIMEOUT_MS,
  webVttToPlainText,
} from './scrapecreators.ts';
import { parseDurationMilliseconds, wantsSmallestVideo } from '../videoLimits.ts';

const MAX_COMMENTS = 10;

export interface TikTokVideoResponse {
  aweme_detail?: TikTokAwemeDetail;
  transcript?: string;
  no_watermark_video_url?: string;
}

interface TikTokCommentsResponse {
  comments?: TikTokComment[];
}

export interface TikTokAwemeDetail {
  aweme_id?: string;
  desc?: string;
  /** The "AI-generated" label: 0 none, 1 set by the creator, 2 set by TikTok. Often missing. */
  aigc_info?: { aigc_label_type?: number; created_by_ai?: boolean };
  /** A photo post (TikTok photo mode): its slides. Its `video` is the music only. */
  image_post_info?: { images?: { display_image?: { url_list?: string[] } }[] };
  author?: { unique_id?: string; nickname?: string; uid?: string };
  video?: TikTokCoverFields & {
    duration?: number;
    has_watermark?: boolean;
    play_addr?: { url_list?: string[] };
    download_no_watermark_addr?: { url_list?: string[] };
    /** The same video at several qualities. */
    bit_rate?: TikTokBitRate[];
  };
}

export interface TikTokBitRate {
  bit_rate?: number;
  gear_name?: string;
  play_addr?: { url_list?: string[]; data_size?: number | string };
}

interface TikTokCoverFields {
  cover?: { url_list?: string[] };
  dynamic_cover?: { url_list?: string[] };
  origin_cover?: { url_list?: string[] };
  ai_dynamic_cover?: { url_list?: string[] };
  animated_cover?: { url_list?: string[] };
}

interface TikTokComment {
  text?: string;
  user?: { unique_id?: string; nickname?: string; uid?: string };
}

/** Fetches TikTok video metadata via ScrapeCreators for the content ladder. */
export async function fetchTikTokMeta(url: string): Promise<PlatformMeta> {
  const [videoResponse, commentsResponse] = await Promise.all([
    scrapeCreatorsGet<TikTokVideoResponse>(
      '/v2/tiktok/video',
      // Not trimmed: `trim` drops the AI label (aigc_info). Same price (checked 2026-12-14).
      { url, get_transcript: 'true' },
      { timeoutMs: TRANSCRIPT_TIMEOUT_MS },
    ),
    scrapeCreatorsGet<TikTokCommentsResponse>('/v1/tiktok/video/comments', {
      url,
      trim: 'true',
    }).catch(() => ({ comments: [] as TikTokComment[] })),
  ]);

  const detail = videoResponse.aweme_detail;
  if (!detail) {
    throw new FetchError('tiktok.ts: fetchTikTokMeta', 'TikTok video not found', { url });
  }

  const authorId = detail.author?.unique_id ?? detail.author?.nickname;
  const authorUid = detail.author?.uid;
  const topComments = mapTikTokComments(commentsResponse.comments ?? [], authorId, authorUid);

  const transcript = videoResponse.transcript
    ? webVttToPlainText(videoResponse.transcript)
    : undefined;

  const videoId = detail.aweme_id ?? extractTikTokId(url) ?? undefined;

  // TikTok's oEmbed used to be a fallback here; it stopped returning thumbnail_url (checked 2026-11-22).
  const thumbnailCandidates = extractTikTokThumbnails(detail.video, videoResponse as Record<string, unknown>);

  const slideUrls = tiktokSlideUrls(detail);
  // A photo post's "video" is its music: there is nothing to watch (slides.ts).
  const durationSeconds = slideUrls.length > 0 ? undefined : parseDurationMilliseconds(detail.video?.duration);

  return {
    description: detail.desc?.trim() || undefined,
    thumbnailUrl: thumbnailCandidates[0],
    thumbnailCandidates,
    captions: transcript || undefined,
    topComments,
    videoUrl: slideUrls.length > 0 ? undefined : resolveTikTokVideoUrl(videoResponse, detail, durationSeconds),
    ...(slideUrls.length > 0 ? { slideUrls } : {}),
    contentId: videoId,
    durationSeconds,
    ...(hasTikTokAiLabel(detail) ? { aiLabel: 'tiktok' as const } : {}),
  };
}

/** Whether TikTok shows its "AI-generated" label on the post, whoever set it. */
export function hasTikTokAiLabel(detail: TikTokAwemeDetail): boolean {
  const type = detail.aigc_info?.aigc_label_type;
  return typeof type === 'number' && type > 0;
}

function mapTikTokComments(
  comments: TikTokComment[],
  authorId?: string,
  authorUid?: string,
): PostComment[] {
  return comments
    .slice(0, MAX_COMMENTS)
    .map((comment) => {
      const text = comment.text?.trim() ?? '';
      const commentAuthor = comment.user?.unique_id ?? comment.user?.nickname;
      const isCreator =
        Boolean(authorId && commentAuthor && commentAuthor.toLowerCase() === authorId.toLowerCase()) ||
        Boolean(authorUid && comment.user?.uid && comment.user.uid === authorUid);
      return { text, isCreator };
    })
    .filter((comment) => comment.text.length > 0);
}

/** A photo post's slides in order, each as a JPEG when TikTok offers one (it lists HEIC first). */
export function tiktokSlideUrls(detail: TikTokAwemeDetail): string[] {
  return (detail.image_post_info?.images ?? [])
    .map((image) => {
      const urls = (image.display_image?.url_list ?? []).filter((url) => typeof url === 'string' && url.trim());
      return urls.find((url) => /\.jpe?g(\?|$)/i.test(url)) ?? urls.find((url) => !/\.heic(\?|$)/i.test(url));
    })
    .filter((url): url is string => Boolean(url));
}

/** The URL of the smallest quality on offer, by file size, then bit rate. */
export function pickSmallestTikTokVideo(bitRates: TikTokBitRate[] | undefined): string | undefined {
  const size = (entry: TikTokBitRate) => {
    const bytes = Number(entry.play_addr?.data_size);
    return Number.isFinite(bytes) && bytes > 0 ? bytes : Number.POSITIVE_INFINITY;
  };
  const rate = (entry: TikTokBitRate) =>
    typeof entry.bit_rate === 'number' && entry.bit_rate > 0 ? entry.bit_rate : Number.POSITIVE_INFINITY;
  const [smallest] = (bitRates ?? [])
    .filter((entry) => firstUrlList(entry.play_addr))
    .sort((a, b) => size(a) - size(b) || rate(a) - rate(b));
  return smallest ? firstUrlList(smallest.play_addr) : undefined;
}

export function resolveTikTokVideoUrl(
  response: TikTokVideoResponse,
  detail: TikTokAwemeDetail,
  durationSeconds?: number,
): string | undefined {
  // Long videos: the smallest quality, so more of them fit under the inline video cap.
  if (wantsSmallestVideo(durationSeconds)) {
    const smallest = pickSmallestTikTokVideo(detail.video?.bit_rate);
    if (smallest) return smallest;
  }

  if (response.no_watermark_video_url) return response.no_watermark_video_url;

  const noWatermark = firstUrlList(detail.video?.download_no_watermark_addr);
  if (noWatermark) return noWatermark;

  if (!detail.video?.has_watermark) {
    return firstUrlList(detail.video?.play_addr);
  }

  return firstUrlList(detail.video?.play_addr);
}

export { EMPTY_PLATFORM_META };

/**
 * A video's cover pictures, best first, for the cover backfill: one ScrapeCreators call, no comments.
 * Stored links have no @handle (`tiktok.com/video/<id>`), which ScrapeCreators refused on 2026-11-23;
 * any handle works, TikTok resolves the video by its id.
 */
export async function fetchTikTokThumbnails(videoId: string): Promise<string[]> {
  const response = await scrapeCreatorsGet<TikTokVideoResponse>('/v2/tiktok/video', {
    url: `https://www.tiktok.com/@tiktok/video/${videoId}`,
  });
  const detail = response.aweme_detail;
  if (!detail) throw new FetchError('tiktok.ts: fetchTikTokThumbnails', 'TikTok video not found', { videoId });
  return extractTikTokThumbnails(detail.video, response as Record<string, unknown>);
}
