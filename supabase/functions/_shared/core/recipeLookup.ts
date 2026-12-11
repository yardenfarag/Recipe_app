import type { Db } from './supabaseAdmin.ts';
import {
  extractFacebookId,
  extractInstagramId,
  extractPinterestId,
  extractTikTokId,
  extractYouTubeId,
  recipeUrlsMatch,
  type Platform,
} from '../extraction/platform.ts';

// Moved to supabaseAdmin.ts so core/handler.ts needn't import extraction code (ADR 024 §2). Kept here for the
// functions that still import it from this file.
export { createAuthedSupabase } from './supabaseAdmin.ts';

/** Looks up a saved recipe for the authenticated user that matches the input URL. */
export async function findExistingRecipeForUser(
  supabase: Db,
  inputUrl: string,
  platform: Platform,
  videoId: string | null,
  origin: 'extracted' | 'invented' = 'extracted',
): Promise<Record<string, unknown> | null> {
  // Only the columns the match needs. This runs before every import, and it used to load every saved recipe
  // whole (ingredients, steps, translations) to compare links: slower with every recipe in the Library.
  const { data: recipes, error } = await supabase
    .from('recipes')
    .select('id, original_url, platform, extraction_source')
    .not('original_url', 'is', null);

  if (error || !recipes) {
    console.error('recipeLookup fetch error:', error);
    return null;
  }

  const match = matchingSavedRecipe(recipes, inputUrl, platform, videoId, origin);
  if (!match) return null;

  const { data: recipe, error: recipeError } = await supabase
    .from('recipes')
    .select('*')
    .eq('id', match.id)
    .maybeSingle();
  if (recipeError || !recipe) {
    console.error('recipeLookup fetch error:', recipeError);
    return null;
  }
  return recipe;
}

/** The saved recipe that came from this link, of the wanted kind (extracted or invented), if any. */
export function matchingSavedRecipe<
  T extends { original_url: string | null; platform: string | null; extraction_source: string | null },
>(
  recipes: T[],
  inputUrl: string,
  platform: Platform,
  videoId: string | null,
  origin: 'extracted' | 'invented' = 'extracted',
): T | null {
  const wantInvented = origin === 'invented';
  return (
    recipes.find((recipe) => {
      const invented = recipe.extraction_source === 'invented';
      if (invented !== wantInvented) return false;
      return recipeUrlsMatch(
        inputUrl,
        videoId,
        recipe.original_url ?? undefined,
        (recipe.platform as Platform | undefined | null) ?? platform,
      );
    }) ?? null
  );
}

export function extractVideoIdForPlatform(url: string, platform: Platform): string | null {
  switch (platform) {
    case 'youtube':
      return extractYouTubeId(url);
    case 'instagram':
      return extractInstagramId(url);
    case 'tiktok':
      return extractTikTokId(url);
    case 'facebook':
      return extractFacebookId(url);
    case 'pinterest':
      return extractPinterestId(url);
    default:
      return null;
  }
}
