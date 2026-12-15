import { useEffect, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import { saveFailedText } from '@/lib/failureText';
import type { PhotoSource } from '@/lib/photoPermission';
import { pickCompressedRecipeImage } from '@/lib/pickCompressedImage';
import { addCookPhoto, removeCookPhoto, setCookPhotoAsCover, type CookPhotoFields } from '@shared/lib/supabase/cookPhotos';
import { showToast } from '@shared/lib/toast';
import type { Recipe } from '@shared/types/recipe';

export type CookPhoto = {
  /** The cook's latest photo of this dish, or null. */
  url: string | null;
  isCover: boolean;
  saving: boolean;
  /** Asks camera or library, then saves the photo in the background. Resolves once the camera or library has closed. */
  pick: () => Promise<void>;
  toggleCover: () => void;
  /** Deletes the photo. Ask first. */
  remove: () => void;
  /** The sheet with the picture to send (PIN-219) is open. */
  sharing: boolean;
  share: () => void;
  stopSharing: () => void;
};

/**
 * The cook's own photo of a saved recipe (PIN-193): adding one after cooking, using it as the cover, removing it.
 * Changes wait in the screen's save `queue`, so a photo is sent after the cook it belongs to. `patch` puts the new
 * photo fields on the recipe on screen.
 */
export function useCookPhoto(
  recipe: Recipe | null | undefined,
  queue: RefObject<Promise<void>>,
  patch: (recipeId: string, change: Partial<CookPhotoFields>) => void,
): CookPhoto {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  // The toast's "Add photo" button holds on to an older render, so it reads the recipe and the state from here.
  const busy = useRef(false);
  const latest = useRef(recipe);
  useEffect(() => {
    if (recipe) latest.current = recipe;
  }, [recipe]);

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = queue.current.then(task);
    queue.current = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async function upload(recipeId: string, base64: string) {
    setSaving(true);
    try {
      patch(recipeId, await enqueue(() => addCookPhoto(recipeId, base64)));
      showToast(t('recipe.cookPhoto.saved'), 'success', {
        // Not on another recipe's page, if they moved on while it was being saved.
        action: { label: t('recipe.share'), onPress: () => latest.current?.id === recipeId && setSharing(true) },
      });
    } catch (err) {
      showToast(saveFailedText(err, t, t('recipe.cookPhoto.saveFailed')), 'error');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return {
    url: recipe?.cook_photo_url ?? null,
    isCover: recipe?.cook_photo_is_cover === true,
    saving,
    pick: async () => {
      const current = latest.current;
      if (!current || busy.current) return;
      busy.current = true;
      let sending = false;
      try {
        const source = await choosePhotoSource(
          current.cook_photo_url ? t('recipeEditor.photo.replace') : t('recipe.cookPhoto.add'),
          t,
        );
        const image = source
          ? await pickCompressedRecipeImage(source, 'recipe.cook_photo', {
              readFailedTitle: t('settings.imageReadFailedTitle'),
              readFailedBody: t('snap.photoTooLarge'),
            })
          : null;
        if (image) {
          sending = true;
          void upload(current.id, image.base64);
        }
      } catch (err) {
        // The camera or the library wouldn't open.
        showToast(saveFailedText(err, t, t('recipe.cookPhoto.saveFailed')), 'error');
      } finally {
        if (!sending) busy.current = false;
      }
    },
    toggleCover: () => {
      if (!recipe) return;
      const recipeId = recipe.id;
      const next = !recipe.cook_photo_is_cover;
      patch(recipeId, { cook_photo_is_cover: next });
      enqueue(() => setCookPhotoAsCover(recipeId, next)).then(
        // Again, in case a change saved before this one put the old value back on screen.
        () => patch(recipeId, { cook_photo_is_cover: next }),
        (err: unknown) => {
          patch(recipeId, { cook_photo_is_cover: !next });
          showToast(saveFailedText(err, t, t('recipe.cookPhoto.coverFailed')), 'error');
        },
      );
    },
    remove: () => {
      if (!recipe) return;
      const recipeId = recipe.id;
      enqueue(() => removeCookPhoto(recipeId)).then(
        (change) => patch(recipeId, change),
        (err: unknown) => showToast(saveFailedText(err, t, t('recipe.cookPhoto.removeFailed')), 'error'),
      );
    },
    sharing: sharing && Boolean(recipe?.cook_photo_url),
    share: () => setSharing(true),
    stopSharing: () => setSharing(false),
  };
}

/** Camera, library, or null when they change their mind. */
function choosePhotoSource(title: string, t: (key: string) => string): Promise<PhotoSource | null> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      undefined,
      [
        { text: t('recipeEditor.photo.camera'), onPress: () => resolve('camera') },
        { text: t('recipeEditor.photo.library'), onPress: () => resolve('library') },
        { text: t('common.cancel'), style: 'cancel', onPress: () => resolve(null) },
      ],
      // Android: a tap outside the alert, or the back button.
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}
