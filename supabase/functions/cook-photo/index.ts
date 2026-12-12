import { handler, HttpError } from '../_shared/core/handler.ts';
import { MAX_PHOTO_BODY_BYTES } from '../_shared/pantry/photoInput.ts';
import { changeCookPhoto, MAX_COOK_PHOTOS_PER_HOUR, parseCookPhotoRequest } from '../_shared/recipes/cookPhoto.ts';

/**
 * POST { action, recipe_id, ... } (PIN-193) -> { status: 'ok', cook_photo_url, cook_photo_is_cover }
 *
 *   add    { image_base64 }  puts the cook's photo on the last time they cooked the recipe
 *   remove                   deletes the photo the recipe shows; an older cook's photo shows then, if there is one
 *
 * Signed-in only, free, no model call. The app shrinks the photo first. "Use as cover" needs no function: the app
 * writes recipes.cook_photo_is_cover itself.
 */
handler(
  { name: 'cook-photo', auth: 'user', maxBodyBytes: MAX_PHOTO_BODY_BYTES, input: parseCookPhotoRequest },
  async ({ input, user, admin }) => {
    if (input.action === 'add') {
      const { data: allowed, error } = await admin.rpc('take_rate_limit', {
        p_bucket: 'cook_photo',
        p_key: user.id,
        p_window: '1 hour',
        p_max: MAX_COOK_PHOTOS_PER_HOUR,
      });
      if (error) throw new HttpError(500, 'server_error', "Couldn't save the photo.");
      if (!allowed) throw new HttpError(429, 'rate_limited', 'Too many photos at once. Try again later.');
    }
    return { status: 'ok', ...(await changeCookPhoto(admin, user.id, input)) };
  },
);
