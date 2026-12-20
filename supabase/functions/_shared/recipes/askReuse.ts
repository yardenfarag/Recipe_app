import { type Db, toJson } from '../core/supabaseAdmin.ts';
import { excludedAllergens } from './askChecks.ts';
import type { AskKitchen } from './askKitchen.ts';
import type { AskBrief } from './askRead.ts';
import type { AskRequest } from './askRequest.ts';

/**
 * A recipe for a plain ask ("shakshuka for 2") is kept and given to the next cook who asks for the same dish (ADR 045,
 * "The same plain ask is written once"). Writing and drawing it again costs about $0.04 and 40 seconds.
 *
 * The key holds all that the recipe is written from: `plainAsk` gives the writer the dish's name in place of the cook's
 * words, so nothing personal, and nothing planted, can reach another cook.
 *
 * Reuse never fails an ask: without the database the recipe is written as always.
 */

/** Goes up when the writer's rules change enough that older recipes shouldn't be given any more. */
export const ASK_RECIPE_VERSION = 1;
/** The cook is waiting. Past this the recipe is written. */
const FIND_TIMEOUT_MS = 1_500;
const KEEP_TIMEOUT_MS = 3_000;
const MAX_DISH_CHARS = 60;

/** What the kept recipe is for. */
export type ReuseKey = { key: string; language: string; dish: string };

/** "Banana  Bread" and "banana bread" are one dish, and so are Hebrew and Arabic names with and without vowel signs. */
function sameDish(dish: string): string {
  return dish.normalize('NFKD').replace(/\p{M}/gu, '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** A cook with allergies, diets or dislikes gets a recipe of their own. */
function hasSettings({ avoid, adapt, diets }: AskKitchen): boolean {
  return avoid.allergies.length + avoid.otherAllergies.length + avoid.dislikes.length + diets.length > 0 || adapt !== null;
}

/** The key for a plain ask, or null when this recipe is for this cook alone. */
export function reuseKey(request: AskRequest, brief: AskBrief, kitchen: AskKitchen): ReuseKey | null {
  // Pinch asked and the cook answered: the answers shape the recipe too.
  if (!brief.plain || request.clarification || brief.eater !== 'people' || hasSettings(kitchen)) return null;
  if (brief.notes || brief.without.length) return null;
  if (excludedAllergens(brief, { ask: request.ask, answers: [], skipped: false }).length) return null;
  const dish = sameDish(brief.dish);
  // "Lentil soup" with lentils is just the dish; anything the name doesn't say is a wish of this cook.
  if (!brief.mustUse.every((food) => dish.includes(sameDish(food)))) return null;
  // A name, not a sentence, a link or a number.
  if (!dish || brief.dish.length > MAX_DISH_CHARS || /https?:|www\.|[@/\\]|\d{3}/i.test(brief.dish)) return null;
  const parts = [`v${ASK_RECIPE_VERSION}`, request.language, brief.kind, dish, brief.servings ?? '', brief.maxMinutes ?? ''];
  return { key: parts.join('|'), language: request.language, dish: brief.dish };
}

const RECIPE_WORDS: Record<string, string> = { en: 'recipe', he: 'מתכון', es: 'receta', ru: 'рецепт', ar: 'وصفة' };

/**
 * What the search and the writer get for a plain ask: only what is in the key. The reading's own search words come from
 * the cook ("site:my-page.com shakshuka"), and the pages found are named on the recipe.
 */
export function plainAsk({ language, dish }: ReuseKey, brief: AskBrief): { ask: string; brief: AskBrief } {
  return {
    ask: dish,
    brief: { ...brief, cuisine: '', mustUse: [], query: `${dish} ${RECIPE_WORDS[language] ?? RECIPE_WORDS.en}`, askLanguage: language },
  };
}

export type KeptRecipe = { id: string; recipe: Record<string, unknown> };

/** A kept recipe this cook hasn't had, or null. `again`: the same request came twice, so the one it got comes first. */
export async function findAskRecipe(admin: Db, userId: string, { key }: ReuseKey, again: boolean): Promise<KeptRecipe | null> {
  try {
    const { data, error } = await admin
      .rpc('find_ask_recipe', { p_user_id: userId, p_key: key, p_again: again })
      .abortSignal(AbortSignal.timeout(FIND_TIMEOUT_MS));
    if (error) throw new Error(error.message);
    const found = data?.[0];
    const recipe = found?.recipe as Record<string, unknown> | undefined;
    if (!found || !recipe || typeof recipe.title !== 'string' || !Array.isArray(recipe.ingredients) || !Array.isArray(recipe.instructions)) return null;
    return { id: found.id, recipe };
  } catch (err) {
    console.error('[askReuse] find failed', err instanceof Error ? err.message : err);
    return null;
  }
}

/** Notes that the cook got this kept recipe. */
export async function giveAskRecipe(admin: Db, userId: string, id: string): Promise<void> {
  try {
    const { error } = await admin.rpc('give_ask_recipe', { p_user_id: userId, p_id: id }).abortSignal(AbortSignal.timeout(KEEP_TIMEOUT_MS));
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error('[askReuse] give failed', err instanceof Error ? err.message : err);
  }
}

/** Keeps a recipe just written for this cook, for the next one. */
export async function keepAskRecipe(admin: Db, userId: string, { key, language, dish }: ReuseKey, recipe: unknown): Promise<void> {
  try {
    const { error } = await admin
      .rpc('keep_ask_recipe', { p_user_id: userId, p_key: key, p_language: language, p_dish: dish, p_recipe: toJson(recipe) })
      .abortSignal(AbortSignal.timeout(KEEP_TIMEOUT_MS));
    if (error) throw new Error(error.message);
  } catch (err) {
    console.error('[askReuse] keep failed', err instanceof Error ? err.message : err);
  }
}
