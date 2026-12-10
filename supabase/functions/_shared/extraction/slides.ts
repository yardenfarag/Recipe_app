/**
 * A photo post's slides (TikTok photo mode): still pictures shown one after the other, with music. The recipe is
 * often written over them, one ingredient a slide. Such a post has no video: the "video" link ScrapeCreators gives
 * for it is the music alone. On 9 Dec 2026 a S'mores Cookies slideshow came back as "No recipe found" because the
 * video model was sent that music, and another model, sent the same file, made up a lemon cake.
 */

import { readBodyCapped, safeFetch } from '../core/safeFetch.ts';
import type { Platform } from './platform.ts';

/** Slides read at most: TikTok allows 35, and the S'mores post had 22. About 1,600 tokens a slide. */
export const MAX_SLIDES = 25;
/** One slide's size cap: TikTok's 1080 px JPEGs are 20-350 KB. */
const MAX_SLIDE_BYTES = 1_500_000;
const SLIDE_TIMEOUT_MS = 10_000;

export type SlidePart = { imageBase64: string; mimeType: string };

/** The Referer a platform's image CDN expects for its slides. */
export function slideReferer(platform: Platform): string | undefined {
  if (platform === 'tiktok') return 'https://www.tiktok.com/';
  if (platform === 'instagram') return 'https://www.instagram.com/';
  return undefined;
}

/**
 * Downloads the slides in order, side by side, and keeps the ones that load. One timer covers them all, so a slow
 * slide can't hold the import up.
 */
export async function fetchSlides(urls: readonly string[], referer?: string): Promise<SlidePart[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SLIDE_TIMEOUT_MS);
  const started = Date.now();
  try {
    const slides = await Promise.all(
      urls.slice(0, MAX_SLIDES).map(async (url): Promise<SlidePart | null> => {
        try {
          const headers: Record<string, string> = {
            Accept: 'image/jpeg,image/png,image/webp,image/*;q=0.8',
            'User-Agent':
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          };
          if (referer) headers.Referer = referer;
          const res = await safeFetch(url, { headers, signal: controller.signal });
          if (!res.ok) {
            await res.body?.cancel();
            return null;
          }
          const mimeType = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
          // HEIC is left out: not every vision model reads it. tiktokSlideUrls asks for JPEG first.
          if (!/^image\/(jpeg|png|webp)$/.test(mimeType)) {
            await res.body?.cancel();
            return null;
          }
          const bytes = await readBodyCapped(res, MAX_SLIDE_BYTES);
          if (!bytes || bytes.byteLength < 100) return null;
          return { imageBase64: encodeBase64(bytes), mimeType };
        } catch {
          return null;
        }
      }),
    );
    const kept = slides.filter((slide): slide is SlidePart => slide !== null);
    console.log('[slides] downloaded', {
      asked: Math.min(urls.length, MAX_SLIDES),
      kept: kept.length,
      ms: Date.now() - started,
    });
    return kept;
  } finally {
    clearTimeout(timeout);
  }
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
