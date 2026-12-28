/** Normalized post metadata consumed by the extraction ladder. */
export interface PostComment {
  text: string;
  isCreator: boolean;
}

/** A platform that labels posts made with AI, and lets us read the label. */
export type AiLabel = 'youtube' | 'instagram' | 'tiktok';

/** A stored or posted value as an AI label, or null. */
export function readAiLabel(value: unknown): AiLabel | null {
  return value === 'youtube' || value === 'instagram' || value === 'tiktok' ? value : null;
}

/** Where a pin's link can lead to a post, which has its own reader. */
export type SocialPostPlatform = 'instagram' | 'tiktok' | 'facebook' | 'youtube';

export interface PlatformMeta {
  description?: string;
  /** Page or video title when the platform provides one. */
  title?: string;
  thumbnailUrl?: string;
  /**
   * The source's other pictures of the post, best first (imageSize.ts). persistThumbnail tries them
   * when `thumbnailUrl` turns out to be small.
   */
  thumbnailCandidates?: string[];
  /** Transcript / captions text when the scraper provides it. */
  captions?: string;
  topComments: PostComment[];
  /** Direct MP4/CDN URL for the video step of the ladder. */
  videoUrl?: string;
  /** A photo post's slides, in order (TikTok photo mode, slides.ts). Such a post has no `videoUrl`. */
  slideUrls?: string[];
  /** ScrapeCreators credits this fetch spent on top of the platform's usual estimate (YouTube transcript). */
  scrapeCredits?: number;
  /** Source video length in seconds when the platform reports it. */
  durationSeconds?: number;
  /** Platform-native content id when resolved (e.g. TikTok numeric id from short links). */
  contentId?: string;
  /**
   * The platform labels this post as made with AI (PIN-227, ADR 041). Unset means no label was found, which doesn't
   * make the post real.
   */
  aiLabel?: AiLabel;
  /** The post's stable URL when the fetch resolved one (a Facebook share link becomes its reel or post). */
  canonicalUrl?: string;
  /**
   * Set when the meta was read from another kind of source than the link's platform: a Pinterest pin
   * that links to a recipe site comes back as that web page, and the ladder then runs as `web` (PIN-70).
   * A pin with no video that links to a social post comes back as that post.
   */
  readAs?: 'web' | SocialPostPlatform;
  /** The social post's own link when `readAs` names its platform; the ladder's `sourceUrl`. */
  readUrl?: string;
}

export const EMPTY_PLATFORM_META: PlatformMeta = { topComments: [] };
