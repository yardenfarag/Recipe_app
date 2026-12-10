import type { Platform } from '../extraction/platform.ts';
import type { PlatformMeta } from '../extraction/platformMeta.ts';
import { isVideoTooLong } from '../extraction/videoLimits.ts';

/**
 * True when a link's post picture is the only thing invent can read, so the picture goes to the
 * photo model. That is a post with no caption, comments or transcript, and either no video the
 * model can watch (an Instagram photo post) or a video that is too long. Without this the text
 * model got nothing but the link and answered "no recipe" (5 Dec 2026, an Instagram photo post).
 */
export function inventsFromPostPicture(platform: Platform, meta: PlatformMeta | null): boolean {
  if (platform === 'photo' || platform === 'web' || !meta) return false;
  // A photo post's slides are all read in the ladder, not just its first picture (slides.ts).
  if (meta.slideUrls?.length) return false;
  if (hasTextSources(meta)) return false;
  return !meta.videoUrl?.trim() || isVideoTooLong(meta.durationSeconds);
}

export function hasTextSources(meta: PlatformMeta): boolean {
  return (
    Boolean(meta.description?.trim()) ||
    meta.topComments.length > 0 ||
    Boolean(meta.captions?.trim())
  );
}
