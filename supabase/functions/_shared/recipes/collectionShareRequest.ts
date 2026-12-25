import { HttpError } from '../core/httpError.ts';

/** 18 random bytes, base64url (generateToken in recipeShareSnapshot.ts). */
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CollectionShareRequest =
  | { action: 'share'; collectionId: string }
  | { action: 'get'; token: string }
  | { action: 'recipe'; token: string; recipeId: string }
  /** `recipeId` null: all of them, and a collection for them. */
  | { action: 'save'; token: string; recipeId: string | null };

export const linkGone = () => new HttpError(404, 'share_not_found', 'This link doesn’t work anymore.');
const invalid = () => new HttpError(400, 'invalid_request', 'Invalid request');

export function parseCollectionShareRequest(body: unknown): CollectionShareRequest {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const { action, collection_id, token, recipe_id } = body as Record<string, unknown>;

  if (action === 'share') {
    if (typeof collection_id !== 'string' || !UUID.test(collection_id)) throw invalid();
    return { action, collectionId: collection_id };
  }
  if (action !== 'get' && action !== 'recipe' && action !== 'save') throw invalid();

  // A token that can't be one is a link that doesn't work, the same as one that is gone.
  if (typeof token !== 'string' || !TOKEN.test(token.trim())) throw linkGone();
  const link = token.trim();
  if (action === 'get') return { action, token: link };
  if (action === 'save' && (recipe_id === undefined || recipe_id === null)) return { action, token: link, recipeId: null };
  if (typeof recipe_id !== 'string' || !UUID.test(recipe_id)) throw linkGone();
  return { action, token: link, recipeId: recipe_id.toLowerCase() };
}
