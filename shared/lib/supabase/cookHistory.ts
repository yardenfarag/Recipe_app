import type { Recipe } from '../../types/recipe';
import { monthBounds, type Cook, type Month, type MonthCook } from '../cookMonth';
import { supabase } from './client';

/** More than anyone cooks in years. Past it, only the oldest are left out. */
const MAX_COOKS = 1000;

/** Every time this cook marked a recipe cooked, newest first (PIN-194). Row level security keeps it to their own. */
export async function fetchCooks(): Promise<Cook[]> {
  const { data, error } = await supabase
    .from('recipe_cooks')
    .select('recipe_id, cooked_at')
    .order('cooked_at', { ascending: false })
    .limit(MAX_COOKS);
  if (error) throw error;
  return data;
}

export type MonthRecipe = Pick<Recipe, 'id' | 'title' | 'image_url' | 'image_generated' | 'cook_photo_url' | 'cook_photo_is_cover'>;

/** One month's cooks with their recipes and photos, newest first. */
export async function fetchMonthCooks(month: Month): Promise<MonthCook<MonthRecipe>[]> {
  const { from, before } = monthBounds(month);
  const { data, error } = await supabase
    .from('recipe_cooks')
    .select('recipe_id, cooked_at, photo_url, recipe:recipes(id, title, image_url, image_generated, cook_photo_url, cook_photo_is_cover)')
    .gte('cooked_at', from)
    .lt('cooked_at', before)
    .order('cooked_at', { ascending: false });
  if (error) throw error;
  return data as MonthCook<MonthRecipe>[];
}
