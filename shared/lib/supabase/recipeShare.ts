import { FunctionsHttpError } from '@supabase/supabase-js';

import { supabase } from './client';
import type { IngredientSwap } from '../ingredientSwaps';
import { cleanShareName } from '../shareName';
import { readSharedVersion, readSwaps, type ShareChoice, type SharedVersion } from '../shareVersion';
import type { ExtractedRecipe } from '../../types/recipe';

export type RecipeSharePreview = ExtractedRecipe;

type CreateShareResult =
  | { status: 'ok'; token: string; url: string; reused: boolean }
  | { status: 'failed'; message: string; code?: string };

type GetShareResult =
  /** `version`: the sender's own version of the recipe. Null when they didn't change it. */
  | { status: 'ok'; token: string; recipe: RecipeSharePreview; version: SharedVersion | null }
  | { status: 'failed'; message: string; code?: string };

/** What sharing the cook's own version can show. `choice` is what their live link shows now, null when they never chose. */
export type ShareVersionPreview = { swaps: IngredientSwap[]; choice: ShareChoice | null };

type ShareVersionResult =
  /** Null: the server doesn't see it as their own version, so there is nothing to choose. */
  | { status: 'ok'; version: ShareVersionPreview | null }
  | { status: 'failed'; message: string; code?: string };

type ClaimShareResult =
  | { status: 'ok'; recipeId: string; alreadyClaimed: boolean }
  | { status: 'failed'; message: string; code?: string };

async function invokeErrorMessage(error: unknown): Promise<{
  message: string;
  code?: string;
}> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = (await error.context.json()) as { error?: string; message?: string; code?: string };
      if (body.error || body.message) {
        return {
          message: body.error ?? body.message ?? 'Request failed',
          code: body.code,
        };
      }
    } catch {
      // Fall through.
    }
  }
  if (error instanceof Error) return { message: error.message };
  return { message: 'Request failed' };
}

/**
 * Share links always use this domain, whatever EXPO_PUBLIC_LEGAL_BASE_URL says: it is the one
 * the apps claim for universal links / App Links (app.json) and where the share-page Worker runs.
 */
export const SHARE_LINK_ORIGIN = 'https://pinch-app.io';

/** HTTPS share page (workers/share-page): recipe preview, then opens the app or store. */
export function recipeShareLandingUrl(token: string): string {
  return `${SHARE_LINK_ORIGIN}/s/${encodeURIComponent(token)}`;
}

/** Custom-scheme deep link used by the landing page / installed app. */
export function recipeShareAppUrl(token: string): string {
  return `pinch://s/${encodeURIComponent(token)}`;
}

/**
 * The link to a saved recipe. For the cook's own version, `version` is what they chose to show on it; the server works
 * out the swaps itself.
 */
export async function createRecipeShare(recipeId: string, version?: ShareChoice): Promise<CreateShareResult> {
  const { data, error } = await supabase.functions.invoke<{
    status?: string;
    token?: string;
    reused?: boolean;
    error?: string;
    code?: string;
  }>('recipe-share', {
    body: { action: 'create', recipe_id: recipeId, ...(version ? { version } : {}) },
  });

  if (error) {
    const details = await invokeErrorMessage(error);
    return { status: 'failed', message: details.message, code: details.code };
  }

  if (!data?.token) {
    return {
      status: 'failed',
      message: typeof data?.error === 'string' ? data.error : 'Could not create share link',
      code: typeof data?.code === 'string' ? data.code : undefined,
    };
  }

  return {
    status: 'ok',
    token: data.token,
    url: recipeShareLandingUrl(data.token),
    reused: data.reused === true,
  };
}

/** What a link to this recipe would say about the cook's own version, as the server works it out. */
export async function getShareVersion(recipeId: string): Promise<ShareVersionResult> {
  const { data, error } = await supabase.functions.invoke<{
    status?: string;
    version?: { swaps?: unknown; choice?: { swaps?: unknown; name?: unknown } | null } | null;
  }>('recipe-share', {
    body: { action: 'status', recipe_id: recipeId },
  });

  if (error) {
    const details = await invokeErrorMessage(error);
    return { status: 'failed', message: details.message, code: details.code };
  }
  if (data?.status !== 'ok') return { status: 'failed', message: 'Could not load share status' };

  const { version } = data;
  if (!version) return { status: 'ok', version: null };
  const choice = version.choice ? { swaps: version.choice.swaps === true, name: cleanShareName(version.choice.name) } : null;
  return { status: 'ok', version: { swaps: readSwaps(version.swaps), choice } };
}

export async function getRecipeShare(token: string): Promise<GetShareResult> {
  const { data, error } = await supabase.functions.invoke<{
    status?: string;
    token?: string;
    recipe?: RecipeSharePreview;
    version?: unknown;
    error?: string;
    code?: string;
  }>('recipe-share', {
    body: { action: 'get', token },
  });

  if (error) {
    const details = await invokeErrorMessage(error);
    return { status: 'failed', message: details.message, code: details.code };
  }

  if (!data?.recipe || !data.token) {
    return {
      status: 'failed',
      message: typeof data?.error === 'string' ? data.error : 'Share not found',
      code: typeof data?.code === 'string' ? data.code : 'share_not_found',
    };
  }

  return { status: 'ok', token: data.token, recipe: data.recipe, version: readSharedVersion(data.version) };
}

export async function claimRecipeShare(token: string): Promise<ClaimShareResult> {
  const { data, error } = await supabase.functions.invoke<{
    status?: string;
    recipe_id?: string;
    already_claimed?: boolean;
    error?: string;
    code?: string;
  }>('recipe-share', {
    body: { action: 'claim', token },
  });

  if (error) {
    const details = await invokeErrorMessage(error);
    return { status: 'failed', message: details.message, code: details.code };
  }

  if (!data?.recipe_id) {
    return {
      status: 'failed',
      message: typeof data?.error === 'string' ? data.error : 'Could not save shared recipe',
      code: typeof data?.code === 'string' ? data.code : undefined,
    };
  }

  return {
    status: 'ok',
    recipeId: data.recipe_id,
    alreadyClaimed: data.already_claimed === true,
  };
}
