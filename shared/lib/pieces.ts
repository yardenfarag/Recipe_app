import type { Recipe, RecipePieces } from '../types/recipe';

/**
 * How many pieces a recipe makes, shown beside its servings: "4 servings · 20–25 nuggets". Servings are people; a
 * piece is one nugget. The server reads the count at import and stores it with the piece's name in every app language
 * (supabase/functions/_shared/recipes/pieces.ts).
 */

/** Pieces in their right shape, or null when they are missing or say nothing. */
export function readPieces(value: unknown): RecipePieces | null {
  if (typeof value !== 'object' || value === null) return null;
  const { min, max, names } = value as Partial<RecipePieces>;
  if (!Number.isInteger(min) || !Number.isInteger(max) || min! < 2 || max! < min!) return null;
  if (typeof names !== 'object' || names === null) return null;
  const kept = Object.entries(names).filter(([, name]) => typeof name === 'string' && name.trim() !== '');
  return kept.length > 0 ? { min: min!, max: max!, names: Object.fromEntries(kept) } : null;
}

/**
 * The line under the servings stepper, in the app's language and for the servings on screen: "4 servings · 20–25 nuggets".
 * When every serving is one piece it is only "12 cookies": the stepper already says 12. Null when the recipe doesn't say,
 * has no name in that language, or when it comes down to one piece. `servingsLabel` is the app's own "4 servings".
 */
export function piecesLine(
  recipe: Pick<Recipe, 'servings' | 'pieces'>,
  servings: number,
  language: string,
  servingsLabel: string,
): string | null {
  const pieces = readPieces(recipe.pieces);
  const name = pieces?.names[language.slice(0, 2)];
  if (!pieces || !name) return null;
  const own = Math.max(1, recipe.servings);
  const scaled = (count: number) => Math.max(1, Math.round((count * servings) / own));
  const low = scaled(pieces.min);
  const high = scaled(pieces.max);
  if (high < 2) return null; // "1 nuggets"
  // Kept together left to right, so a range doesn't turn around in Hebrew and Arabic.
  const count = low === high ? low.toLocaleString() : `\u2066${low.toLocaleString()}–${high.toLocaleString()}\u2069`;
  const onePieceEach = pieces.min === own && pieces.max === own;
  return onePieceEach ? `${count} ${name}` : `${servingsLabel} · ${count} ${name}`;
}

/**
 * The pieces after a change to the recipe's text. A remix for more people ("for 8") changes the amounts and the servings
 * together, so it makes more pieces; servings corrected on their own, or a swap, leave them. The database does the same
 * for a saved recipe (trigger recipes_scale_pieces); this is for a recipe that isn't saved yet, and for the screen.
 */
export function piecesAfter(
  before: Pick<Recipe, 'servings' | 'pieces' | 'ingredients'>,
  after: Pick<Recipe, 'servings' | 'ingredients'>,
): Recipe['pieces'] {
  const pieces = readPieces(before.pieces);
  if (!pieces || before.servings <= 0 || after.servings === before.servings) return before.pieces;
  if (JSON.stringify(after.ingredients) === JSON.stringify(before.ingredients)) return before.pieces;
  const scaled = (count: number) => Math.max(1, Math.round((count * after.servings) / before.servings));
  return { ...pieces, min: scaled(pieces.min), max: scaled(pieces.max) };
}
