/**
 * How many pieces a recipe makes, next to how many people it serves: "4 servings · 20–25 nuggets". Stored in
 * `recipes.pieces` and `recipe_cards.pieces`, with the piece's name in every app language, so a translated recipe needs
 * nothing more. The apps read it with shared/lib/pieces.ts.
 */

const LANGUAGES = ['en', 'he', 'es', 'ru', 'ar'] as const;
const MAX_PIECES = 1000;
const MAX_NAME_CHARS = 40;
/** "4 servings · 4 portions" says the same thing twice. */
const SERVING_WORDS = /^(portions?|servings?|people|מנות|מנה)$/i;

export type RecipePieces = { min: number; max: number; names: Record<string, string> };
/** {} = looked, and the recipe doesn't say. null in the database = not looked yet. */
export type StoredPieces = RecipePieces | Record<string, never>;

/** Flat on purpose: these models drop nested objects. Spread into a schema's `properties`, after `servings`. */
export const PIECES_SCHEMA_PROPERTIES = {
  pieces_min: {
    type: 'integer',
    description:
      'How many separate pieces the whole recipe makes, only when the source gives that number ("20-25 nuggets" → 20, "makes 18 cookies" → 18). 0 when it gives no number, or the dish is not made in pieces (soup, salad, a cake, a loaf). Never guess, and never copy a number of servings or people.',
  },
  pieces_max: { type: 'integer', description: 'The higher number of a range ("20-25 nuggets" → 25), else the same as pieces_min.' },
  piece_name_en: { type: 'string', description: 'What the pieces are, plural and short, in English: "nuggets", "cookies". "" when pieces_min is 0.' },
  piece_name_he: { type: 'string', description: 'The same in Hebrew.' },
  piece_name_es: { type: 'string', description: 'The same in Spanish.' },
  piece_name_ru: { type: 'string', description: 'The same in Russian, in the form that follows a number like 25 (genitive plural).' },
  piece_name_ar: { type: 'string', description: 'The same in Arabic.' },
} as const;

export const PIECES_REQUIRED = Object.keys(PIECES_SCHEMA_PROPERTIES);

/** A model's flat answer as it is stored. A count of portions, or without a name in English or Hebrew, is dropped. */
export function piecesOf(answer: object): StoredPieces {
  const raw = answer as Record<string, unknown>;
  const names = Object.fromEntries(
    LANGUAGES.map((language) => [language, raw[`piece_name_${language}`]]),
  );
  return readPieces({ min: raw.pieces_min, max: raw.pieces_max, names }) ?? {};
}

/** Stored or incoming pieces in their right shape, or null when they say nothing. */
export function readPieces(value: unknown): RecipePieces | null {
  if (typeof value !== 'object' || value === null) return null;
  const { min, max, names } = value as Record<string, unknown>;
  if (!Number.isInteger(min) || (min as number) < 2) return null;
  const low = min as number;
  const high = Number.isInteger(max) && (max as number) > low ? (max as number) : low;
  if (high > MAX_PIECES || typeof names !== 'object' || names === null) return null;
  const kept: Record<string, string> = {};
  for (const language of LANGUAGES) {
    const name = (names as Record<string, unknown>)[language];
    if (typeof name !== 'string' || !name.trim() || name.trim().length > MAX_NAME_CHARS) continue;
    // A name that repeats the number would show it twice.
    if (/\d/.test(name)) continue;
    kept[language] = name.trim();
  }
  if (SERVING_WORDS.test(kept.en ?? '') || SERVING_WORDS.test(kept.he ?? '')) return null;
  return kept.en || kept.he ? { min: low, max: high, names: kept } : null;
}
