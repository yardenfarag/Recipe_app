/**
 * The recipe a Pinchat question is about, loaded by the server (PIN-245, ADR 046). The app only names the recipe;
 * its text never comes from the app, so a cook can't ask about a recipe they may not open, or slip their own text in
 * as "the recipe".
 *
 * Who may open what:
 * - `library`: the cook's own recipe. Read with the cook's own client, so the database's row rules decide.
 * - `hub`: a Hub card that isn't hidden. Anyone may read those.
 * - `share`: a shared link that wasn't taken back. Holding the link is the right to read it, as on the share page.
 *
 * Anything else, and anything that can't be read, is "not found": the answer never says which.
 */
import { HttpError } from '../core/httpError.ts';
import type { Db } from '../core/supabaseAdmin.ts';
import { hasNoAmount, readAmountGuess } from '../recipes/amountGuess.ts';
import { type PetKey, readTreatFor } from '../recipes/petTreats.ts';
import { resolveRecipeSourceLanguage } from '../recipes/recipeSourceLanguage.ts';
import { cleanLine, type RecipeRef } from './request.ts';
import { type ChatLanguage, isChatLanguage } from './safetyWords.ts';

const MAX_INGREDIENTS = 80;
const MAX_STEPS = 60;
const MAX_NAME_CHARS = 200;
const MAX_STEP_CHARS = 1_500;
const MAX_NOTE_CHARS = 600;
/**
 * All the steps together. A saved recipe can't be longer than this, but a translation row is written by the app and
 * has no limit of its own, and every question sends the whole recipe to a model.
 */
const MAX_STEPS_CHARS = 24_000;

export type ChatIngredient = {
  /** The heading it is listed under. */
  part: string | null;
  name: string;
  /** 0 when the recipe gives no amount. */
  quantity: number;
  unit: string;
  /** The same amount in grams or millilitres, when the recipe has it. */
  metric: { quantity: number; unit: string } | null;
  /** Pinch's guess in grams, millilitres or a count, when the recipe gives no amount (ADR 047). */
  guess?: { quantity: number; unit: string };
};

export type ChatRecipe = {
  kind: RecipeRef['kind'];
  title: string;
  /** The servings the recipe is written for. */
  servings: number;
  ingredients: ChatIngredient[];
  steps: string[];
  /** The cook's own note on a Library recipe. */
  cookNote: string | null;
  /** A homemade treat for these pets (ADR 044). Empty for food for people. */
  treatFor: PetKey[];
  /** The cook changed it to fit their kitchen. */
  ownVersion: boolean;
  /** The language of the text above. */
  language: string;
};

export const recipeNotFound = new HttpError(404, 'recipe_not_found', "Couldn't find this recipe.");

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const rows = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((row) => row && typeof row === 'object' && !Array.isArray(row)) as Record<string, unknown>[] : [];

function amount(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) && n > 0 && n < 1_000_000 ? n : 0;
}

/** `own`: the recipe's own rows, which have the guesses a saved translation lacks. */
function readIngredients(value: unknown, own: unknown): ChatIngredient[] {
  const list = rows(value);
  const ownRows = rows(own);
  return list
    .slice(0, MAX_INGREDIENTS)
    .map((row, index) => {
      const source = ownRows.length === list.length ? ownRows[index] : row;
      const guess = hasNoAmount(row) && hasNoAmount(source) ? readAmountGuess(source.guess) : null;
      const metric = record(row.metric);
      const metricQuantity = amount(metric.quantity);
      const metricUnit = cleanLine(metric.unit, 20);
      return {
        part: cleanLine(row.part, 80) || null,
        name: cleanLine(row.name, MAX_NAME_CHARS),
        quantity: amount(row.quantity),
        unit: cleanLine(row.unit, 30),
        metric: metricQuantity && metricUnit ? { quantity: metricQuantity, unit: metricUnit } : null,
        ...(guess ? { guess: guess.metric } : {}),
      };
    })
    .filter((ingredient) => ingredient.name);
}

function readSteps(value: unknown): string[] {
  const steps: string[] = [];
  let room = MAX_STEPS_CHARS;
  for (const row of rows(value).slice(0, MAX_STEPS)) {
    const step = cleanLine(row.text, Math.min(MAX_STEP_CHARS, room));
    if (!step) continue;
    steps.push(step);
    room -= [...step].length;
    if (room <= 0) break;
  }
  return steps;
}

type RecipeText = { title: unknown; ingredients: unknown; instructions: unknown };

function build(
  kind: RecipeRef['kind'],
  base: Record<string, unknown>,
  text: RecipeText,
  language: string,
  extra: { cookNote?: unknown; ownVersion?: boolean } = {},
): ChatRecipe {
  const servings = amount(base.servings);
  const recipe: ChatRecipe = {
    kind,
    title: cleanLine(text.title, 200),
    servings: servings >= 1 && servings <= 200 ? Math.round(servings) : 1,
    ingredients: readIngredients(text.ingredients, base.ingredients),
    steps: readSteps(text.instructions),
    cookNote: cleanLine(extra.cookNote, MAX_NOTE_CHARS) || null,
    treatFor: readTreatFor(base.treat_for) ?? [],
    ownVersion: extra.ownVersion === true,
    language,
  };
  // A recipe with nothing in it has nothing to ask about.
  if (!recipe.title || (recipe.ingredients.length === 0 && recipe.steps.length === 0)) throw recipeNotFound;
  return recipe;
}

function sourceLanguage(row: Record<string, unknown>): string {
  return resolveRecipeSourceLanguage({
    title: typeof row.title === 'string' ? row.title : '',
    ingredients: rows(row.ingredients),
    instructions: rows(row.instructions),
    source_language: typeof row.source_language === 'string' ? row.source_language : null,
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type RecipeClients = {
  /** The cook's own client, under row level security. */
  authed: Db;
  /** The service client. Used only for what anyone may read: visible Hub cards and live shared links. */
  admin: Db;
};

/**
 * Loads the recipe the cook is looking at, in the language they read it in when a saved translation exists.
 * Throws `recipe_not_found` (404) when there is none they may open.
 */
export async function loadChatRecipe(clients: RecipeClients, ref: RecipeRef, view: ChatLanguage | null): Promise<ChatRecipe> {
  if (ref.kind === 'library') {
    const { data, error } = await clients.authed
      .from('recipes')
      .select('id, title, ingredients, instructions, servings, cook_note, treat_for, source_language, own_version, kitchen_adapted_summary, extraction_source')
      .eq('id', ref.id)
      .maybeSingle();
    if (error) throw new Error(`recipe read failed: ${error.message}`);
    if (!data) throw recipeNotFound;
    const row = data as Record<string, unknown>;
    const own = row.extraction_source !== 'manual' && (row.own_version === true || Boolean(row.kitchen_adapted_summary));
    const written = sourceLanguage(row);
    if (view && view !== written) {
      const { data: translation } = await clients.authed
        .from('recipe_translations')
        .select('title, ingredients, instructions')
        .eq('recipe_id', ref.id)
        .eq('language_code', view)
        .maybeSingle();
      if (translation) return build('library', row, translation, view, { cookNote: row.cook_note, ownVersion: own });
    }
    return build('library', row, row as RecipeText, written, { cookNote: row.cook_note, ownVersion: own });
  }

  if (ref.kind === 'hub') {
    const query = clients.admin
      .from('recipe_cards')
      .select('id, title, ingredients, instructions, servings, treat_for, source_language')
      .is('hidden_at', null);
    const { data, error } = await (UUID.test(ref.id) ? query.eq('id', ref.id) : query.eq('public_slug', ref.id)).maybeSingle();
    if (error) throw new Error(`card read failed: ${error.message}`);
    if (!data) throw recipeNotFound;
    const row = data as Record<string, unknown>;
    const written = sourceLanguage(row);
    if (view && view !== written) {
      const { data: translation } = await clients.admin
        .from('recipe_card_translations')
        .select('title, ingredients, instructions')
        .eq('card_id', String(row.id))
        .eq('language_code', view)
        .maybeSingle();
      if (translation) return build('hub', row, translation, view);
    }
    return build('hub', row, row as RecipeText, written);
  }

  const { data, error } = await clients.admin
    .from('recipe_shares')
    .select('snapshot')
    .eq('token', ref.token)
    .is('revoked_at', null)
    .maybeSingle();
  if (error) throw new Error(`share read failed: ${error.message}`);
  const snapshot = record((data as { snapshot?: unknown } | null)?.snapshot);
  if (!data || typeof snapshot.title !== 'string') throw recipeNotFound;
  return build('share', snapshot, snapshot as RecipeText, sourceLanguage(snapshot));
}

/** The app language a recipe's text is in, or null for any other language. */
export function recipeChatLanguage(recipe: ChatRecipe): ChatLanguage | null {
  return isChatLanguage(recipe.language) ? recipe.language : null;
}
