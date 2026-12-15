"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { addCookPhoto, removeCookPhoto, setCookPhotoAsCover, type CookPhotoFields } from "@shared/lib/supabase/cookPhotos";
import { showToast } from "@shared/lib/toast";
import type { Recipe } from "@shared/types/recipe";

import { compressImageFile } from "@/lib/compressImage";
import type { SaveQueue } from "@/lib/recipe/actions/saveQueue";

export type CookPhoto = {
  /** The cook's latest photo of this dish, or null. */
  url: string | null;
  isCover: boolean;
  saving: boolean;
  /** Opens the file picker (camera or gallery on a phone). Call it straight from a tap, or the browser blocks it. */
  pick: () => void;
  toggleCover: () => void;
  /** Deletes the photo. Ask first. Says so itself when it fails. */
  remove: () => Promise<void>;
  /** The dialog with the picture to send (PIN-219) is open. */
  sharing: boolean;
  share: () => void;
  stopSharing: () => void;
};

/**
 * The cook's own photo of a saved recipe (PIN-193): adding one after cooking, using it as the cover, removing it.
 * `input` goes on a hidden file input that stays on the page, so the picker can be opened from a dialog or a toast.
 * Photos are saved in the page's `queue`, after the cook they belong to.
 */
export function useCookPhoto(recipe: Recipe, queue: SaveQueue, patch: (change: Partial<CookPhotoFields>) => void) {
  const { t } = useTranslation();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  async function add(file: File) {
    if (saving) return;
    setSaving(true);
    try {
      const image = await compressImageFile(file);
      if (!image) {
        showToast(t("snap.photoTooLarge"), "error");
        return;
      }
      patch(await queue.run(() => addCookPhoto(recipe.id, image.base64)));
      // Left the page meanwhile: there is nothing to open Share on.
      showToast(t("recipe.cookPhoto.saved"), "success", here.current ? { action: { label: t("recipe.share"), onPress: () => here.current && setSharing(true) } } : undefined);
    } catch {
      showToast(t("recipe.cookPhoto.saveFailed"), "error");
    } finally {
      setSaving(false);
    }
  }

  const photo: CookPhoto = {
    url: recipe.cook_photo_url ?? null,
    isCover: recipe.cook_photo_is_cover === true,
    saving,
    pick: () => {
      // The "Add a photo" on the toast outlives the page by a few seconds.
      if (here.current) input.current?.click();
      else router.push(`/recipe/${recipe.id}`);
    },
    toggleCover: () => {
      const next = !recipe.cook_photo_is_cover;
      patch({ cook_photo_is_cover: next });
      queue.run(() => setCookPhotoAsCover(recipe.id, next)).catch(() => {
        patch({ cook_photo_is_cover: !next });
        showToast(t("recipe.cookPhoto.coverFailed"), "error");
      });
    },
    remove: async () => {
      try {
        patch(await queue.run(() => removeCookPhoto(recipe.id)));
      } catch {
        showToast(t("recipe.cookPhoto.removeFailed"), "error");
      }
    },
    sharing: sharing && Boolean(recipe.cook_photo_url),
    share: () => setSharing(true),
    stopSharing: () => setSharing(false),
  };

  return {
    photo,
    input: {
      ref: input,
      type: "file",
      accept: "image/*",
      hidden: true,
      tabIndex: -1,
      "aria-hidden": true,
      "data-testid": "cook-photo-input",
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        // Cleared so choosing the same photo again still counts.
        event.target.value = "";
        if (file) void add(file);
      },
    } as const,
  };
}
