import { supabase } from './client';
import { untypedInsert, untypedUpdate } from './dbTypes';
import {
  detectPlatform,
  extractContentId,
  extractInstagramId,
  extractTikTokId,
  recipeUrlsMatch,
} from '../platformUrls';
import { untouchedSince } from '../ownVersion';
import { recipeContentEquals } from '../recipeContentEquals';
import { extractYouTubeId, recipeUrlsMatch as youtubeUrlsMatch } from '../youtube';
import { recipeMatchesUrlOrigin, type RecipeUrlOrigin } from '../recipeOrigin';
import { type ExtractedRecipe, LockedField, Recipe, type RecipeCheckNote } from '../../types/recipe';

/** Recipe fields owned by the client on insert — server generates id/created_at. */
export type NewRecipe = Omit<Recipe, 'id' | 'created_at' | 'user_id'>;

const DEFAULT_PAGE_SIZE = 40;

export async function fetchRecipes(): Promise<Recipe[]> {
  const { data, error } = await supabase
    .from('recipes')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data as unknown as Recipe[];
}

export async function fetchRecipesPage(
  offset = 0,
  limit = DEFAULT_PAGE_SIZE,
): Promise<{ recipes: Recipe[]; total: number }> {
  const { data, error, count } = await supabase
    .from('recipes')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;
  const recipes = (data ?? []) as unknown as Recipe[];
  const total = typeof count === 'number' ? count : offset + recipes.length;
  return { recipes, total };
}

/** How many recipes are saved, without loading them. */
export async function fetchRecipeCount(): Promise<number> {
  const { count, error } = await supabase.from('recipes').select('id', { count: 'exact', head: true });
  if (error) throw error;
  return count ?? 0;
}

/** Finds a saved recipe matching a source URL without loading the full library. */
export async function fetchRecipeByUrl(
  url: string,
  origin: RecipeUrlOrigin = 'extracted',
): Promise<Recipe | null> {
  const trimmed = url.trim();
  if (!trimmed) return null;

  const platform = detectPlatform(trimmed);
  const matchesOrigin = (row: Recipe) => recipeMatchesUrlOrigin(row, origin);

  if (platform === 'youtube') {
    const videoId = extractYouTubeId(trimmed);
    if (videoId) {
      const { data, error } = await supabase
        .from('recipes')
        .select('*')
        .eq('platform', 'youtube')
        .ilike('original_url', `%${videoId}%`);

      if (error) throw error;
      const match = (data as unknown as Recipe[] | null)?.find(
        (row) => matchesOrigin(row) && youtubeUrlsMatch(trimmed, row.original_url),
      );
      return match ?? null;
    }
  }

  if (platform === 'instagram') {
    const shortcode = extractInstagramId(trimmed);
    if (shortcode) {
      const { data, error } = await supabase
        .from('recipes')
        .select('*')
        .eq('platform', 'instagram')
        .ilike('original_url', `%${shortcode}%`);

      if (error) throw error;
      const match = (data as unknown as Recipe[] | null)?.find(
        (row) => matchesOrigin(row) && recipeUrlsMatch(trimmed, row.original_url, 'instagram'),
      );
      return match ?? null;
    }
  }

  if (platform === 'tiktok') {
    const videoId = extractTikTokId(trimmed);
    if (videoId) {
      const { data, error } = await supabase
        .from('recipes')
        .select('*')
        .eq('platform', 'tiktok')
        .ilike('original_url', `%${videoId}%`);

      if (error) throw error;
      const match = (data as unknown as Recipe[] | null)?.find(
        (row) => matchesOrigin(row) && recipeUrlsMatch(trimmed, row.original_url, 'tiktok'),
      );
      return match ?? null;
    }
  }

  const contentId = extractContentId(trimmed, platform);
  if (contentId && platform !== 'unknown') {
    const { data, error } = await supabase
      .from('recipes')
      .select('*')
      .eq('platform', platform)
      .ilike('original_url', `%${contentId}%`);

    if (error) throw error;
    const match = (data as unknown as Recipe[] | null)?.find(
      (row) => matchesOrigin(row) && recipeUrlsMatch(trimmed, row.original_url, platform),
    );
    if (match) return match;
  }

  const { data, error } = await supabase
    .from('recipes')
    .select('*')
    .eq('original_url', trimmed);

  if (error) throw error;
  const exact = (data as unknown as Recipe[] | null)?.find(matchesOrigin) ?? null;
  if (exact || platform !== 'web') return exact;

  const { data: canonicalId, error: canonicalError } = await supabase.rpc('library_recipe_for_url', {
    p_platform: 'web',
    p_url: trimmed,
  });
  if (canonicalError) {
    // The canonical lookup ships with migration 0037. Until that is applied, exact URL match stands.
    if (canonicalError.code === 'PGRST202') return null;
    throw canonicalError;
  }
  if (typeof canonicalId !== 'string' || !canonicalId) return null;

  const canonical = await fetchRecipeById(canonicalId);
  return canonical && matchesOrigin(canonical) ? canonical : null;
}

export async function fetchRecipeById(id: string): Promise<Recipe | null> {
  const { data, error } = await supabase.from('recipes').select('*').eq('id', id).single();

  if (error) {
    if (error.code === 'PGRST116') return null; // no rows
    throw error;
  }
  return data as unknown as Recipe;
}

export async function saveRecipe(recipe: NewRecipe): Promise<Recipe> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) throw new Error('Must be signed in to save a recipe');

  const {
    translations: _translations,
    display_title: _displayTitle,
    ...persistable
  } = recipe;

  const { data, error } = await supabase
    .from('recipes')
    .insert(untypedInsert<'recipes'>({
      ...persistable,
      source_language: persistable.source_language ?? 'en',
      user_id: userData.user.id,
    }))
    .select()
    .single();

  if (error) throw error;
  return data as unknown as Recipe;
}

export async function deleteRecipe(id: string): Promise<void> {
  const { error } = await supabase.from('recipes').delete().eq('id', id);
  if (error) throw error;
}

/** Renames a saved recipe's canonical title. */
export async function renameRecipe(id: string, title: string): Promise<void> {
  const trimmed = title.trim();
  if (!trimmed) throw new Error('Recipe name is required.');

  const { error } = await supabase.from('recipes').update({ title: trimmed }).eq('id', id);
  if (error) throw error;
}

export async function setRecipeFavorite(id: string, isFavorite: boolean): Promise<void> {
  const { error } = await supabase.from('recipes').update({ is_favorite: isFavorite }).eq('id', id);
  if (error) {
    if (error.message.includes('is_favorite') || error.code === 'PGRST204') {
      throw new Error(
        'Favorites are not enabled yet — run migration 0004_recipe_favorites.sql in Supabase.',
      );
    }
    throw error;
  }
}

/**
 * Saves tags the user set by hand. They are locked (ADR 018), so a background recalculation from
 * an earlier edit never overwrites them; "Reset to Pinch's estimate" in the editor unlocks them.
 */
export async function setRecipeTags(id: string, tags: string[]): Promise<void> {
  const { data: current } = await supabase.from('recipes').select('locked_fields').eq('id', id).single();
  const locked = (current as Pick<Recipe, 'locked_fields'> | null)?.locked_fields ?? [];
  const locked_fields: LockedField[] = locked.includes('tags') ? locked : [...locked, 'tags'];

  const { error } = await supabase.from('recipes').update({ tags, locked_fields }).eq('id', id);
  if (error) {
    if (error.message.includes('tags') || error.code === 'PGRST204') {
      throw new Error(
        'Recipe tags are not enabled yet — run migration 0008_recipe_tags.sql in Supabase.',
      );
    }
    throw error;
  }
}

export type RecipeContentUpdate = {
  title: string;
  servings: number;
  ingredients: Recipe['ingredients'];
  instructions: Recipe['instructions'];
  calories?: number;
  /** PIN-80. Write it with calories: calories that change without it clear it (database trigger). */
  nutrition?: Recipe['nutrition'];
  extraction_status?: Recipe['extraction_status'];
  missing_fields?: string[];
  estimated_time_minutes?: number | null;
  cost_estimate?: Recipe['cost_estimate'] | null;
  effort_level?: Recipe['effort_level'] | null;
  tags?: string[];
  kitchen_adapted_summary?: string | null;
  kitchen_original?: Recipe['kitchen_original'] | null;
  /** ADR 017. undefined = leave the stored list alone; null = not analysed; [] = none needed. */
  appliances?: Recipe['appliances'];
  /**
   * The language the text is in, when it is not the recipe's so far: a translation on screen was changed (swap,
   * remix) and became the recipe's text (PIN-187). Written in the same update as the text, so the words and their
   * language never disagree. undefined = the language stays.
   */
  source_language?: string;
};

/** The `recipes` columns an update writes. Optional fields are only written when provided. */
export function recipeContentUpdateRow(content: RecipeContentUpdate): Record<string, unknown> {
  return {
    title: content.title,
    servings: content.servings,
    ingredients: content.ingredients,
    instructions: content.instructions,
    calories: content.calories,
    ...(content.nutrition !== undefined ? { nutrition: content.nutrition } : {}),
    ...(content.extraction_status ? { extraction_status: content.extraction_status } : {}),
    ...(content.missing_fields ? { missing_fields: content.missing_fields } : {}),
    ...(content.estimated_time_minutes !== undefined
      ? { estimated_time_minutes: content.estimated_time_minutes }
      : {}),
    ...(content.cost_estimate !== undefined ? { cost_estimate: content.cost_estimate } : {}),
    ...(content.effort_level !== undefined ? { effort_level: content.effort_level } : {}),
    ...(content.tags ? { tags: content.tags } : {}),
    ...(content.kitchen_adapted_summary !== undefined
      ? { kitchen_adapted_summary: content.kitchen_adapted_summary }
      : {}),
    ...(content.kitchen_original !== undefined
      ? { kitchen_original: content.kitchen_original }
      : {}),
    ...(content.appliances !== undefined ? { appliances: content.appliances } : {}),
    ...(content.source_language ? { source_language: content.source_language } : {}),
  };
}

/** Persists remix / swap / repair edits on an already-saved recipe (canonical fields only). */
export async function updateRecipeContent(id: string, content: RecipeContentUpdate): Promise<Recipe> {
  const existing = await fetchRecipeById(id);
  const languageChanged = Boolean(content.source_language) && content.source_language !== existing?.source_language;
  // The stored translations are of the old words, or were made from another language.
  const textChanged = !existing || languageChanged || !recipeContentEquals(existing, content);

  const { data, error } = await supabase
    .from('recipes')
    .update(untypedUpdate<'recipes'>(recipeContentUpdateRow(content)))
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;

  const saved = data as unknown as Recipe;
  await afterContentSaved(existing, saved, textChanged);
  return saved;
}

/** Drops what was made from the old words, and asks for a new diet check. */
async function afterContentSaved(existing: Recipe | null, saved: Recipe, textChanged: boolean): Promise<void> {
  // Only drop overlays when canonical text or its language actually changed (remix / swap / edit).
  if (textChanged) {
    await supabase.from('recipe_translations').delete().eq('recipe_id', saved.id);
  }
  // New ingredient names clear the diets the meal plan reads (PIN-77): ask for a new check, in the background.
  if (saved.diets == null && ingredientNamesChanged(existing?.ingredients, saved.ingredients)) {
    void supabase.functions.invoke('label-recipe-diets', { body: { recipe_id: saved.id } }).catch(() => undefined);
  }
}

/**
 * Saves a recipe adapted in the background (PIN-233), and gives the saved row. Null, with nothing written, when the cook
 * edited, swapped, remixed, adapted or deleted it since `before` was read: what they did stays. A new name stays too.
 */
export async function saveAdaptedRecipe(before: Recipe, adapted: ExtractedRecipe): Promise<Recipe | null> {
  const now = await fetchRecipeById(before.id);
  if (!now || !untouchedSince(before, now)) return null;
  const original = adapted.kitchen_original ?? null;
  const renamed = now.title !== before.title;
  const content: RecipeContentUpdate = {
    title: renamed ? now.title : adapted.title,
    servings: adapted.servings,
    ingredients: adapted.ingredients,
    instructions: adapted.instructions,
    calories: adapted.calories,
    nutrition: adapted.nutrition ?? null,
    kitchen_adapted_summary: adapted.kitchen_adapted_summary,
    kitchen_original: original && renamed ? { ...original, title: now.title } : original,
    ...(adapted.appliances !== before.appliances ? { appliances: adapted.appliances } : {}),
    source_language: adapted.source_language,
  };
  // The same question again, in the update itself, for a change made since the read above.
  const { data, error } = await supabase
    .from('recipes')
    .update(untypedUpdate<'recipes'>(recipeContentUpdateRow(content)))
    .eq('id', now.id)
    .eq('title', now.title)
    .eq('servings', now.servings)
    .eq('own_version', false)
    .is('kitchen_adapted_summary', null)
    .is('kitchen_original', null)
    .select()
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const saved = data as unknown as Recipe;
  // It is saved: a translation that couldn't be dropped doesn't change that.
  await afterContentSaved(now, saved, true).catch(() => undefined);
  return saved;
}

function ingredientNamesChanged(before: Recipe['ingredients'] | undefined, after: Recipe['ingredients'] | undefined): boolean {
  const names = (list: Recipe['ingredients'] | undefined) =>
    (list ?? []).map((ing) => (ing.name ?? '').trim().toLowerCase()).join('|');
  return names(before) !== names(after);
}

/**
 * The recipe reads as it was saved again, after a remix was undone: it is no longer "Your version". Its own update, after
 * the text's: the database marks any update that changes the text.
 */
export async function clearOwnVersion(id: string): Promise<void> {
  const { error } = await supabase.from('recipes').update({ own_version: false }).eq('id', id);
  if (error) throw error;
}

/** Only the notes on what looks wrong (PIN-231), for a page that opened before the check was done. */
export async function fetchRecipeNotes(id: string): Promise<RecipeCheckNote[] | null> {
  const { data, error } = await supabase.from('recipes').select('check_notes').eq('id', id).maybeSingle();
  if (error) throw error;
  return (data?.check_notes ?? null) as unknown as RecipeCheckNote[] | null;
}

/** "Got it": the cook read the notes. An empty list, so a check that finishes late doesn't bring them back. */
export async function dismissRecipeNotes(id: string): Promise<void> {
  const { error } = await supabase.from('recipes').update({ check_notes: [] }).eq('id', id);
  if (error) throw error;
}

const COOK_NOTE_MAX = 160;

/** Marks a recipe as cooked (date + optional one-line note). */
export async function setRecipeCooked(
  id: string,
  cooked: { last_cooked_at: string; cook_note?: string | null },
): Promise<Recipe> {
  const note =
    typeof cooked.cook_note === 'string' ? cooked.cook_note.trim().slice(0, COOK_NOTE_MAX) : '';
  const { data, error } = await supabase
    .from('recipes')
    .update({
      last_cooked_at: cooked.last_cooked_at,
      cook_note: note || null,
    })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  return data as unknown as Recipe;
}

/** How long the first-cook celebration waits to find out it is due, before the ordinary note shows instead. */
const FIRST_COOK_CHECK_MS = 1500;

/**
 * Whether the account has never cooked anything but `recipeId`: asked as that recipe is marked cooked for the first
 * time, for the one-time celebration (PIN-193). It looks at other recipes only, so it doesn't matter whether this
 * cook is saved yet. Deleted recipes still count. False when it can't tell in time.
 */
export async function isFirstCookEver(recipeId: string): Promise<boolean> {
  const check = async () => {
    const { data, error } = await supabase
      .from('recipe_cooks')
      .select('id')
      .or(`recipe_id.is.null,recipe_id.neq.${recipeId}`)
      .limit(1);
    return !error && data.length === 0;
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), FIRST_COOK_CHECK_MS);
  });
  return Promise.race([check().catch(() => false), tooLate]).finally(() => clearTimeout(timer));
}

/** What a tile needs to show a cooked recipe: its name, picture and when. */
