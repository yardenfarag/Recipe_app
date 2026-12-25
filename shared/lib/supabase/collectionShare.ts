import { FunctionsHttpError } from '@supabase/supabase-js';

import { homeCounts } from '../homeCounts';
import type { PetKey } from '../petFoods';
import { readSharedVersion, type SharedVersion } from '../shareVersion';
import type { ExtractedRecipe, Recipe } from '../../types/recipe';
import { supabase } from './client';
import { SHARE_LINK_ORIGIN } from './recipeShare';

/** The most recipes one link holds (MAX_SHARED_RECIPES in _shared/recipes/collectionShare.ts). */
export const MAX_SHARED_RECIPES = 50;

/** A recipe in the list of a shared collection. `saved_id`: the one the person looking already has. */
export type SharedCollectionItem = {
  id: string;
  title: string;
  image_url?: string;
  estimated_time_minutes?: number;
  treat_for?: PetKey[];
  source_language?: string;
  saved_id?: string;
};

export type SharedCollection = {
  name: string;
  /** The person looking is the one who shares it. Then `collection_id` is their collection. */
  own: boolean;
  collection_id?: string;
  recipes: SharedCollectionItem[];
};

export type SharedCollectionRecipe = {
  collectionName: string;
  recipe: ExtractedRecipe;
  version: SharedVersion | null;
  savedId: string | null;
};

/** What the server answered instead. `code`: share_not_found, collection_empty… (collection-share/index.ts). */
export class CollectionShareError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'CollectionShareError';
  }
}

export const isLinkGone = (err: unknown) => err instanceof CollectionShareError && err.code === 'share_not_found';

/** The public page (workers/share-page): a preview for the chat, the recipes, and the way into the apps. */
export function collectionShareUrl(token: string): string {
  return `${SHARE_LINK_ORIGIN}/c/${encodeURIComponent(token)}`;
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>('collection-share', { body });
  if (error instanceof FunctionsHttpError) {
    const answer = (await error.context.json().catch(() => null)) as { message?: string; code?: string } | null;
    throw new CollectionShareError(answer?.message ?? error.message, answer?.code);
  }
  if (error) throw error;
  if (!data) throw new CollectionShareError('No answer');
  return data;
}

/** Makes the link, or refreshes the copy behind it. `count` of the collection's `total` recipes are on it. */
export async function shareCollection(collectionId: string): Promise<{ url: string; count: number; total: number }> {
  const { token, count, total } = await call<{ token: string; count: number; total: number }>({ action: 'share', collection_id: collectionId });
  return { url: collectionShareUrl(token), count, total };
}

export async function fetchSharedCollection(token: string): Promise<SharedCollection> {
  return (await call<{ collection: SharedCollection }>({ action: 'get', token })).collection;
}

export async function fetchSharedCollectionRecipe(token: string, recipeId: string): Promise<SharedCollectionRecipe> {
  const answer = await call<{ recipe: ExtractedRecipe; version?: unknown; collection_name: string; saved_id?: string }>({
    action: 'recipe',
    token,
    recipe_id: recipeId,
  });
  return {
    collectionName: answer.collection_name,
    recipe: answer.recipe,
    version: readSharedVersion(answer.version),
    savedId: answer.saved_id ?? null,
  };
}

/** Saves one recipe from the link. Gives the saved copy, or the one they already had (`added` false). */
export async function saveSharedCollectionRecipe(token: string, recipeId: string): Promise<{ recipeId: string; added: boolean }> {
  const { recipe_ids, added } = await call<{ recipe_ids: string[]; added: number }>({ action: 'save', token, recipe_id: recipeId });
  if (!recipe_ids[0]) throw new CollectionShareError('Nothing was saved', 'claim_failed');
  homeCounts.bump(added);
  return { recipeId: recipe_ids[0], added: added > 0 };
}

/** Saves every recipe they don't have yet, and puts them all in a collection with the same name. */
export async function saveSharedCollection(token: string): Promise<{ collectionId: string; added: number }> {
  const { collection_id, added } = await call<{ collection_id: string | null; added: number }>({ action: 'save', token });
  if (!collection_id) throw new CollectionShareError('No collection was made', 'claim_failed');
  homeCounts.bump(added);
  return { collectionId: collection_id, added };
}

/** The recipe as a card in a list draws it. */
export function sharedItemToListRecipe(item: SharedCollectionItem): Recipe {
  return {
    id: item.id,
    title: item.title,
    image_url: item.image_url,
    estimated_time_minutes: item.estimated_time_minutes,
    ...(item.treat_for?.length ? { treat_for: item.treat_for } : {}),
    source_language: item.source_language ?? 'en',
    ingredients: [],
    instructions: [],
    servings: 1,
    extraction_status: 'full',
    tags: [],
  };
}
