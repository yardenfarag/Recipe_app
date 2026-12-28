import type { FailedImport } from '../failedImports';
import type { LocalizedContent } from '../inAppMessages';
import type { Ingredient, Instruction } from '../../types/recipe';
import { supabase } from './client';
import { toJson } from './dbTypes';

/** Links cooks couldn't import, newest first: the open cases, or the closed ones. Admins only: the database checks. */
export async function fetchFailedImports(query: { open: boolean; includeAdmins: boolean }): Promise<FailedImport[]> {
  const { data, error } = await supabase.rpc('admin_failed_imports', {
    p_open: query.open,
    p_include_admins: query.includeAdmins,
  });
  if (error) throw error;
  return (data ?? []) as unknown as FailedImport[];
}

/** One of the admin's own recipes, to pick from. */
export type OwnRecipe = { id: string; title: string; image_url: string | null; created_at: string };

/** What the cook will get, read when a recipe is picked. */
export type OwnRecipeDetail = OwnRecipe & {
  servings: number;
  ingredients: Ingredient[];
  instructions: Instruction[];
  /** Its title in other languages. */
  titles: Record<string, string>;
};

/**
 * The admin's newest recipes that can be sent (`admin_send_failed_import` refuses the rest): complete, and not remixed
 * or changed for their own kitchen.
 */
export async function fetchSendableRecipes(search: string): Promise<OwnRecipe[]> {
  const { data: auth, error: authError } = await supabase.auth.getSession();
  if (authError) throw authError;
  const userId = auth.session?.user.id;
  if (!userId) return [];
  let query = supabase
    .from('recipes')
    .select('id, title, image_url, created_at')
    .eq('user_id', userId)
    .eq('extraction_status', 'full')
    .is('kitchen_original', null)
    .is('kitchen_adapted_summary', null);
  const words = search.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
  if (words) query = query.ilike('title', `%${words}%`);
  const { data, error } = await query.order('created_at', { ascending: false }).limit(12);
  if (error) throw error;
  return data ?? [];
}

export async function fetchSendableRecipe(id: string): Promise<OwnRecipeDetail> {
  const { data, error } = await supabase
    .from('recipes')
    .select('id, title, image_url, created_at, servings, ingredients, instructions, recipe_translations(language_code, title)')
    .eq('id', id)
    .single();
  if (error) throw error;
  const { recipe_translations: translations, ...recipe } = data;
  return {
    ...recipe,
    ingredients: recipe.ingredients as unknown as Ingredient[],
    instructions: recipe.instructions as unknown as Instruction[],
    titles: Object.fromEntries(translations.map((t) => [t.language_code, t.title])),
  };
}

/**
 * Adds a copy of the recipe to the cook's Library and shows them the message. Once per case; returns the copy's id.
 * With `emailIfUnseen` the same words go by email when they haven't seen the message in a day.
 */
export async function sendFailedImport(
  caseId: string,
  recipeId: string,
  content: Record<string, LocalizedContent>,
  emailIfUnseen: boolean,
): Promise<string> {
  const { data, error } = await supabase.rpc('admin_send_failed_import', {
    p_id: caseId,
    p_recipe_id: recipeId,
    p_content: toJson(content),
    p_email_if_unseen: emailIfUnseen,
  });
  if (error) throw error;
  return data;
}

/** Saves the recipe the agent prepared to the admin's own Library, to check and send from there. Returns its id. */
export async function takeProposal(caseId: string): Promise<string> {
  const { data, error } = await supabase.rpc('admin_take_failed_import_proposal', { p_id: caseId });
  if (error) throw error;
  return data;
}

/** Asks the agent to look again at its next hourly run. What it prepared before is dropped. */
export async function retryFailedImport(caseId: string): Promise<void> {
  const { error } = await supabase.rpc('admin_retry_failed_import', { p_id: caseId });
  if (error) throw error;
}

/** Sets an open case aside, or brings one back. */
export async function dismissFailedImport(caseId: string, dismissed: boolean): Promise<void> {
  const { error } = await supabase.rpc('admin_dismiss_failed_import', { p_id: caseId, p_dismissed: dismissed });
  if (error) throw error;
}
