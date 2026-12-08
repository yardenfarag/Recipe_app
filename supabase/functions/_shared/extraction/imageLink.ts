/**
 * A link straight to a picture (a .jpg on a blog's image server, say) is read as a Snapped photo. The page
 * reader only reads webpages, so on 7 Dec 2026 such a link failed seven times in a row with "That link doesn't
 * look like a recipe webpage."
 */

import { fetchImageAsBase64 } from './persistThumbnail.ts';

const IMAGE_PATH = /\.(jpe?g|png|webp|gif|avif)$/i;

/** True when the link's path ends in a picture's file name (the query, like `?strip=all`, is ignored). */
export function isImageLink(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && IMAGE_PATH.test(parsed.pathname);
  } catch {
    return false;
  }
}

/** The picture behind an image link, ready to Snap, or null when it isn't one or can't be loaded. */
export async function imageLinkAsPhoto(
  url: string,
  fetchImage: typeof fetchImageAsBase64 = fetchImageAsBase64,
): Promise<{ base64: string; mimeType: string } | null> {
  if (!isImageLink(url)) return null;
  const picture = await fetchImage({ sourceUrl: url });
  console.log('[image-link] read as a photo', { ok: Boolean(picture), mimeType: picture?.mimeType ?? null });
  return picture;
}
