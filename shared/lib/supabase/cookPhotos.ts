import { SAME_COOK_MS } from '../cooks';
import type { Recipe } from '../../types/recipe';
import { supabase } from './client';

/** The recipe's photo fields after a change, to put on the recipe in hand. */
export type CookPhotoFields = Required<Pick<Recipe, 'cook_photo_url' | 'cook_photo_is_cover'>>;

type Answer = { status?: string; cook_photo_url?: string | null; cook_photo_is_cover?: boolean };

async function changeCookPhoto(body: { action: 'add' | 'remove'; recipe_id: string; image_base64?: string }): Promise<CookPhotoFields> {
  const { data, error } = await supabase.functions.invoke<Answer>('cook-photo', { body });
  if (error) throw error;
  if (data?.status !== 'ok') throw new Error('cook-photo gave no answer');
  return { cook_photo_url: data.cook_photo_url ?? null, cook_photo_is_cover: data.cook_photo_is_cover === true };
}

/**
 * Puts the cook's photo of the dish on the last time they cooked the recipe (PIN-193). Shrink it first. The cook must
 * be saved already, or the server has nothing to put it on. Throws when it couldn't be saved.
 */
export const addCookPhoto = (recipeId: string, imageBase64: string): Promise<CookPhotoFields> =>
  changeCookPhoto({ action: 'add', recipe_id: recipeId, image_base64: imageBase64 });

/** Deletes the photo the recipe shows. An older cook's photo shows then, if there is one. */
export const removeCookPhoto = (recipeId: string): Promise<CookPhotoFields> =>
  changeCookPhoto({ action: 'remove', recipe_id: recipeId });

/** "Use as cover" and "Use the original". */
export async function setCookPhotoAsCover(recipeId: string, isCover: boolean): Promise<void> {
  const { error } = await supabase.from('recipes').update({ cook_photo_is_cover: isCover }).eq('id', recipeId);
  if (error) throw error;
}

/** Answers to "How did it turn out?". `skipped`: the card was closed, so it doesn't come back. */
export type CookVerdict = 'up' | 'down' | 'skipped';

/** How long after cooking the question still makes sense. */
export const ASK_VERDICT_WITHIN_MS = 3 * 24 * 60 * 60 * 1000;

export type CookToAskAbout = {
  id: string;
  recipe: Pick<Recipe, 'id' | 'title' | 'image_url' | 'image_generated' | 'cook_photo_url' | 'cook_photo_is_cover'>;
};

/**
 * The last thing cooked in the past three days that the cook hasn't said anything about, for the "How did it turn
 * out?" card. Not one from the last hour: they may still be eating. Null when there is nothing to ask.
 */
export async function fetchCookToAskAbout(now = new Date()): Promise<CookToAskAbout | null> {
  const { data, error } = await supabase
    .from('recipe_cooks')
    .select('id, recipe:recipes(id, title, image_url, image_generated, cook_photo_url, cook_photo_is_cover)')
    .is('verdict', null)
    .not('recipe_id', 'is', null)
    .gte('cooked_at', new Date(now.getTime() - ASK_VERDICT_WITHIN_MS).toISOString())
    .lte('cooked_at', new Date(now.getTime() - SAME_COOK_MS).toISOString())
    .order('cooked_at', { ascending: false })
    .limit(1);
  if (error) throw error;
  const row = data[0];
  return row?.recipe ? { id: row.id, recipe: row.recipe as CookToAskAbout['recipe'] } : null;
}

export async function saveCookVerdict(cookId: string, verdict: CookVerdict): Promise<void> {
  const { error } = await supabase.from('recipe_cooks').update({ verdict }).eq('id', cookId);
  if (error) throw error;
}
