import { HttpError } from '../core/httpError.ts';
import { parseRecipeId, parseSourceUrl } from '../core/remixUsage.ts';
import { type AmountGuess, hasNoAmount, readAmountGuess } from './amountGuess.ts';
import { cleanPart } from './ingredientAmounts.ts';
import { isRecipeVariantKey, type RecipeVariantKey } from './recipeVariant.ts';
import { type AppLanguage, isAppLanguage } from './translationTargets.ts';

export const MAX_TRANSFORM_BODY_BYTES = 64_000;
const MAX_TITLE_CHARS = 200;
const MAX_INGREDIENTS = 60;
const MAX_INSTRUCTIONS = 50;
const MAX_INGREDIENT_NAME_CHARS = 160;
const MAX_UNIT_CHARS = 40;
const MAX_INSTRUCTION_CHARS = 1_000;
const MAX_QUANTITY = 1_000_000;
const MAX_SERVINGS = 1_000;
const MAX_CALORIES = 10_000_000;

interface RequestBody {
  variant?: string;
  instruction?: string;
  kitchen_auto_apply?: boolean;
  translate_to?: unknown;
  takes?: unknown;
  stream?: unknown;
  request_id?: unknown;
  recipe_id?: string;
  original_url?: string;
  recipe?: {
    id?: string;
    original_url?: string;
    title?: string;
    servings?: unknown;
    ingredients?: unknown[];
    instructions?: unknown[];
    calories?: unknown;
    source_language?: unknown;
  };
}

export interface TransformRequest {
  instruction?: string;
  variant?: RecipeVariantKey;
  /** What the app asked for. The handler still checks the user's kitchen setting. */
  kitchenAutoApply: boolean;
  /**
   * PIN-218: translate the adapted recipe into this app language after answering, for the copy the app saves. Only
   * with `kitchen_auto_apply`; null when not asked. An app that opens the recipe straight away doesn't ask: opening
   * it translates it.
   */
  translateTo: AppLanguage | null;
  /**
   * PIN-204: how many takes the app asked for, 1 to 3. Null when it didn't ask: an app from before Remix 2.0, which
   * gets the old answer with only `recipe`.
   */
  takes: number | null;
  /**
   * PIN-206: the app reads the takes as they are ready (from `remix_results.partial_takes`, by request id), so each one
   * is kept as it passes. Only with a request id and more than one take.
   */
  stream: boolean;
  /**
   * The app's id for this remix (a UUID), or null from an app that sends none. The answer is kept under it, so the
   * app can fetch an answer it never received, and a resent request gets the kept answer (PIN-204).
   */
  requestId: string | null;
  title: string;
  servings: number;
  ingredients: { part?: string; name: string; quantity: number; unit: string; guess?: AmountGuess }[];
  instructions: { step: number; text: string }[];
  calories?: number;
  /** The language the app says the recipe is written in; only used with `translateTo`. */
  sourceLanguage: string | null;
  recipeId: string | null;
  sourceUrl: string | null;
}

const bad = (message: string) => HttpError.legacy(400, message);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A number, or a string that is one ("2.5"); null otherwise. */
function finiteNumber(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value.trim()) : Number.NaN;
  return Number.isFinite(n) ? n : null;
}

/** Rounded and held to 1–1000; missing or not a number is 1. */
export function repairServings(value: unknown): number {
  const n = finiteNumber(value);
  if (n === null) return 1;
  return Math.min(MAX_SERVINGS, Math.max(1, Math.round(n)));
}

/**
 * One ingredient as the model gets it. No name (or not an object) drops it. An amount that is missing, not a number,
 * negative or huge becomes 0, which the prompt shows by name only ("oil for frying", PIN-202). A long name or unit is
 * cut, and a unit that isn't text is left empty.
 */
export function repairIngredient(raw: unknown): TransformRequest['ingredients'][number] | null {
  if (!isRecord(raw) || typeof raw.name !== 'string') return null;
  const name = raw.name.trim().slice(0, MAX_INGREDIENT_NAME_CHARS).trim();
  if (!name) return null;
  const quantity = finiteNumber(raw.quantity);
  const part = cleanPart(raw.part);
  // Not for the model, which reads the amount as missing: the takes get it back (withGuessesFrom).
  const guess = hasNoAmount(raw) ? readAmountGuess(raw.guess) : null;
  return {
    ...(part ? { part } : {}),
    name,
    quantity: quantity !== null && quantity >= 0 && quantity <= MAX_QUANTITY ? quantity : 0,
    unit: typeof raw.unit === 'string' ? raw.unit.trim().slice(0, MAX_UNIT_CHARS).trim() : '',
    ...(guess ? { guess } : {}),
  };
}

export const MAX_TAKES = 3;

/** `takes` from the body: left out (or null) is null; anything else is a whole number from 1 to MAX_TAKES. */
export function parseTakes(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim()) : Number.NaN;
  if (!Number.isFinite(n)) return 1;
  return Math.min(MAX_TAKES, Math.max(1, Math.round(n)));
}

/**
 * transform-recipe's request: `{ variant | instruction, recipe, recipe_id?, original_url?, kitchen_auto_apply?,
 * translate_to?, takes?, stream?, request_id? }`,
 * checked and trimmed. Only a request with no goal, no title, no named ingredient, or too many ingredients or steps
 * is refused, with the old `{ error }` 400 bodies; fields out of shape are repaired (repairIngredient, repairServings).
 * Like the code it came from, a body that isn't an object (`null`, say) or a non-string `variant` / `instruction`
 * throws a TypeError, which is a 500.
 */
export function parseTransformRequest(raw: unknown): TransformRequest {
  const body = raw as RequestBody;

  const instruction = body.instruction?.trim().slice(0, 400) || undefined;
  const variantRaw = body.variant?.trim();
  const variant = variantRaw && isRecipeVariantKey(variantRaw) ? variantRaw : undefined;
  const kitchenAutoApply = body.kitchen_auto_apply === true;
  if (!instruction && !variant) throw bad('Missing "variant" or "instruction" in request body');

  const recipe = body.recipe;
  if (!recipe?.title?.trim()) throw bad('Missing "recipe.title" in request body');
  if (!Array.isArray(recipe.ingredients) || recipe.ingredients.length > MAX_INGREDIENTS) {
    throw bad(`Recipe may include at most ${MAX_INGREDIENTS} ingredients`);
  }
  if (!Array.isArray(recipe.instructions) || recipe.instructions.length > MAX_INSTRUCTIONS) {
    throw bad(`Recipe may include at most ${MAX_INSTRUCTIONS} instructions`);
  }

  // The apps send the recipe as it is on screen (scaled, translated or swapped), so a field out of shape is repaired
  // here, not refused: a 400 for a fractional serving or a null amount stopped real remixes (PIN-204).
  const ingredients = recipe.ingredients
    .map(repairIngredient)
    .filter((i): i is TransformRequest['ingredients'][number] => i !== null);
  if (ingredients.length === 0) throw bad('Recipe must include at least one ingredient');

  // Blank steps are dropped, long ones cut, and all numbered 1, 2, 3… in the order sent, whatever their numbers were.
  const instructions = recipe.instructions
    .map((step) => (isRecord(step) && typeof step.text === 'string' ? step.text.trim() : ''))
    .filter(Boolean)
    .map((text, index) => ({ step: index + 1, text: text.slice(0, MAX_INSTRUCTION_CHARS).trim() }));

  const calories = finiteNumber(recipe.calories);
  const takes = parseTakes(body.takes);
  const requestId = parseRecipeId(body.request_id);

  return {
    instruction,
    variant,
    kitchenAutoApply,
    translateTo: kitchenAutoApply && typeof body.translate_to === 'string' && isAppLanguage(body.translate_to) ? body.translate_to : null,
    takes,
    stream: body.stream === true && requestId !== null && (takes ?? 1) > 1,
    requestId,
    title: recipe.title.trim().slice(0, MAX_TITLE_CHARS).trim(),
    servings: repairServings(recipe.servings),
    ingredients,
    instructions,
    calories: calories !== null && calories >= 0 && calories <= MAX_CALORIES ? calories : undefined,
    sourceLanguage: typeof recipe.source_language === 'string' ? recipe.source_language.trim().slice(0, 20) || null : null,
    recipeId: parseRecipeId(body.recipe_id) ?? parseRecipeId(recipe.id),
    sourceUrl: parseSourceUrl(body.original_url) ?? parseSourceUrl(recipe.original_url),
  };
}
