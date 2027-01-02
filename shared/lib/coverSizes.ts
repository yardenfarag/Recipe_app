/**
 * Small copies of recipe photos (PIN-258, ADR 058). A cover is up to 2,160 pixels tall, so a card or a small circle asks
 * for a copy its own size instead. The server makes the copies a minute or so after a photo is saved
 * (supabase/functions/_shared/extraction/coverCopies.ts) and puts them next to it: web/abc.jpg has web/abc.jpg.card.jpg.
 *
 * Nothing says whether a photo has copies: ask for one, and when it doesn't load, go on to the next address. Photos from
 * other sites, WebP ones and ones just saved have none.
 */

/** `dot`: a circle of about 30 pixels. `row`: up to about 80. `card`: a recipe card. `full`: the photo itself. */
export type CoverSize = 'dot' | 'row' | 'card' | 'full';

// The same rule as cover_copy_path in the database: one of our files, a JPEG or PNG, and not itself a copy.
const HAS_COPIES = /^https?:\/\/[^/?#]+\/storage\/v1\/object\/public\/recipe-thumbnails\/[A-Za-z0-9_./-]+\.(?:jpg|jpeg|png)$/;
const IS_COPY = /\.(?:card|row|dot)\.jpg$/;

/** The address of a small copy, or null for a photo that can't have any. */
export function coverCopy(url: string, size: Exclude<CoverSize, 'full'>): string | null {
  return HAS_COPIES.test(url) && !IS_COPY.test(url) ? `${url}.${size}.jpg` : null;
}

/**
 * Where to load a photo from for a place this size, best first. The full photo falls back to the card's copy, which a
 * phone without a connection may still have.
 */
export function coverSources(url: string, size: CoverSize): string[] {
  const copy = coverCopy(url, size === 'full' ? 'card' : size);
  if (!copy) return [url];
  return size === 'full' ? [url, copy] : [copy, url];
}

/** Copies that didn't load since the app was opened, so each is asked for once and not by every card that shows it. */
const missing = new Set<string>();

/** The address to load now, after those in `failed`. Null when none is left. */
export function coverSource(url: string | null | undefined, size: CoverSize, failed: readonly string[]): string | null {
  if (!url) return null;
  return coverSources(url, size).find((source) => !failed.includes(source) && (source === url || !missing.has(source))) ?? null;
}

/** Call when an address from `coverSource` didn't load. */
export function coverFailed(url: string, source: string) {
  if (source !== url) missing.add(source);
}

/** For tests. */
export function forgetMissingCopies() {
  missing.clear();
}
