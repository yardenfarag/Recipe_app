// PIN-193: the cook's own photo of a dish they cooked. It is stored on the cook (recipe_cooks.photo_url); a trigger
// shows the latest one on the recipe. Private to the owner: shares and the Hub copy recipes.image_url, never this.
import { THUMBNAIL_BUCKET } from '../account/userPhotos.ts';
import { HttpError } from '../core/httpError.ts';
import type { Db } from '../core/supabaseAdmin.ts';
import { coverCopyPaths } from '../extraction/coverCopies.ts';
import { persistUploadedPhoto } from '../extraction/persistThumbnail.ts';
import { parsePhoto, type PhotoMime } from '../pantry/photoInput.ts';

/** Far more than a cook adds; enough to stop a runaway client from filling Storage. */
export const MAX_COOK_PHOTOS_PER_HOUR = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CookPhotoRequest =
  | { action: 'add'; recipeId: string; photo: { base64: string; mime: PhotoMime } }
  | { action: 'remove'; recipeId: string };

/** What the recipe shows afterwards. */
export type CookPhotoState = { cook_photo_url: string | null; cook_photo_is_cover: boolean };

const notCooked = new HttpError(409, 'not_cooked', 'Mark the recipe cooked first.');
const notFound = new HttpError(404, 'not_found', 'Recipe not found.');
const serverError = new HttpError(500, 'server_error', "Couldn't save the photo.");

export function parseCookPhotoRequest(raw: unknown): CookPhotoRequest {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const recipeId = body.recipe_id;
  if (typeof recipeId !== 'string' || !UUID.test(recipeId)) {
    throw new HttpError(400, 'invalid_request', 'recipe_id is required.');
  }
  if (body.action === 'add') return { action: 'add', recipeId, photo: parsePhoto(body.image_base64) };
  if (body.action === 'remove') return { action: 'remove', recipeId };
  throw new HttpError(400, 'invalid_action', 'Unknown action.');
}

/** The storage path of a photo in this person's own folder, or null for any other address. */
export function ownPhotoPath(url: string | null, userId: string): string | null {
  const marker = `/${THUMBNAIL_BUCKET}/photo/${userId}/`;
  const at = url?.indexOf(marker) ?? -1;
  if (!url || at === -1) return null;
  const file = url.slice(at + marker.length);
  return /^[A-Za-z0-9-]+\.[a-z0-9]+$/.test(file) ? `photo/${userId}/${file}` : null;
}

/** Best effort: a file left behind goes with the account. */
async function removeFile(admin: Db, url: string | null, userId: string): Promise<void> {
  const path = ownPhotoPath(url, userId);
  if (!path) return;
  const { error } = await admin.storage.from(THUMBNAIL_BUCKET).remove([path, ...coverCopyPaths(path)]);
  if (error) console.error('[cook-photo] old file not removed', error.message);
}

type CookRow = { id: string; photo_url: string | null };

/** The last time this person cooked the recipe (`withPhoto`: the last time that has a photo). */
async function latestCook(admin: Db, userId: string, recipeId: string, withPhoto: boolean): Promise<CookRow | null> {
  let query = admin.from('recipe_cooks').select('id, photo_url').eq('user_id', userId).eq('recipe_id', recipeId);
  if (withPhoto) query = query.not('photo_url', 'is', null);
  const { data, error } = await query
    .order('cooked_at', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw serverError;
  return data;
}

async function setPhoto(admin: Db, cookId: string, url: string | null): Promise<void> {
  const { error } = await admin.from('recipe_cooks').update({ photo_url: url }).eq('id', cookId);
  if (error) throw serverError;
}

async function shownPhoto(admin: Db, userId: string, recipeId: string): Promise<CookPhotoState> {
  const { data, error } = await admin
    .from('recipes')
    .select('cook_photo_url, cook_photo_is_cover')
    .eq('id', recipeId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw serverError;
  if (!data) throw notFound;
  return data;
}

/** Adds a photo to the last cook of the recipe, in place of the one it had, or removes the one the recipe shows. */
export async function changeCookPhoto(
  admin: Db,
  userId: string,
  request: CookPhotoRequest,
  persist = persistUploadedPhoto,
): Promise<CookPhotoState> {
  const { recipeId } = request;
  const cook = await latestCook(admin, userId, recipeId, request.action === 'remove');
  if (request.action === 'remove') {
    if (cook) {
      await setPhoto(admin, cook.id, null);
      await removeFile(admin, cook.photo_url, userId);
    }
    return await shownPhoto(admin, userId, recipeId);
  }

  if (!cook) throw notCooked;
  const url = await persist({ imageBase64: request.photo.base64, mimeType: request.photo.mime, userId });
  if (!url) throw serverError;
  try {
    await setPhoto(admin, cook.id, url);
  } catch (error) {
    await removeFile(admin, url, userId);
    throw error;
  }
  await removeFile(admin, cook.photo_url, userId);
  return await shownPhoto(admin, userId, recipeId);
}
