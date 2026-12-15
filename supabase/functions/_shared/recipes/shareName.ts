// A copy of shared/lib/shareName.ts for the Edge Functions, which cannot import shared/ (PIN-238, ADR 042). Do not edit
// below the marker: copy the file again instead. shareVersionCopies_test.ts fails when the two differ.
// --- copy of shared/lib/shareName.ts ---
/**
 * The first name a cook may put on a recipe they share ("Dana’s version", ADR 042). Anyone with the link reads it, on a
 * page and in the title of a chat preview, so only what a name is made of gets through: letters, spaces, apostrophes
 * and hyphens. No digits, dots, slashes or @, so it can't carry a link, a handle or a phone number.
 *
 * The Edge Functions keep an exact copy (supabase/functions/_shared/recipes/shareName.ts), because they can't import
 * `shared/`. So this file imports nothing; after a change, copy it again. A Deno test fails until you do.
 */

export const SHARE_NAME_MAX = 30;

/** The name as it will be shown, or null when nothing of it is left. Cleaning a cleaned name changes nothing. */
export function cleanShareName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const kept = value
    .slice(0, 400)
    // Every way to type an apostrophe, the Hebrew geresh too (ג׳ורג׳).
    .replace(/['`´ʼ‘’׳]/g, '’')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    // Also turns decorated letters (𝓓𝓪𝓷𝓪) into plain ones.
    .normalize('NFKC')
    // What a name doesn't have becomes a space, so "a.b" doesn't turn into one word. This takes the invisible
    // characters too: zero-width ones, and the ones that turn the text around them.
    .replace(/[^\p{L}\p{M}’ -]+/gu, ' ')
    // Accents and vowel points belong to a letter, a few at most.
    .replace(/(^|[^\p{L}\p{M}])\p{M}+/gu, '$1')
    .replace(/(\p{M}{4})\p{M}+/gu, '$1')
    .replace(/([’-])[’-]+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  const short = [...kept].slice(0, SHARE_NAME_MAX).join('').replace(/^[ ’-]+|[ -]+$/g, '');
  return /\p{L}/u.test(short) ? short : null;
}
