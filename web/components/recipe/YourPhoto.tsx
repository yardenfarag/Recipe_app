"use client";

import { Camera, Share, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { IconButton } from "@/components/ui/IconButton";
import { Spinner } from "@/components/ui/Spinner";
import type { CookPhoto } from "@/lib/recipe/actions/useCookPhoto";

/**
 * "Your photo" on a recipe the cook has cooked (PIN-193): their picture of the dish with "Share" (PIN-219) and "Use as
 * cover", or the way to add one for whoever skipped it after cooking.
 */
export function YourPhoto({ photo }: { photo: CookPhoto }) {
  const { t } = useTranslation();
  const [removing, setRemoving] = useState(false);
  if (!photo.url) {
    return (
      <div>
        {photo.saving ? (
          <Spinner label={t("recipe.cookPhoto.saving")} className="min-h-9 text-sm" />
        ) : (
          <Button variant="secondary" size="sm" className="pointer-coarse:h-11" trackId="recipe.cook_photo.add" onClick={photo.pick}>
            <Camera aria-hidden className="h-4 w-4" />
            {t("recipe.cookPhoto.add")}
          </Button>
        )}
      </div>
    );
  }
  return (
    <section aria-label={t("recipe.cookPhoto.yours")} data-testid="your-photo" className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3.5 gap-y-2.5 rounded-2xl bg-element p-2.5">
      {/* Shrunk before it was sent, and served from our own storage: nothing for next/image to do. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.url} alt={t("recipe.cookPhoto.yours")} loading="lazy" decoding="async" className="h-24 w-24 rounded-xl bg-selected object-cover md:row-span-2 md:h-28 md:w-28" />
      <div className="md:self-end">
        <h2 className="text-base leading-snug font-bold text-text">{t("recipe.cookPhoto.yours")}</h2>
        <p className="text-[13px] text-muted">{t("recipe.cookPhoto.onlyYou")}</p>
        {photo.saving ? null : <ShareButton photo={photo} trackId="recipe.cook_photo.share" className="mt-2 pointer-coarse:h-11" />}
      </div>
      {/* Beside the photo on a wide screen; under it on a phone, where the three buttons then fit on one line. */}
      <div className="max-md:col-span-2 md:self-start">
        {photo.saving ? (
          <Spinner label={t("recipe.cookPhoto.saving")} className="text-sm" />
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="outline" size="sm" className="pointer-coarse:h-11" trackId={photo.isCover ? "recipe.cook_photo.use_original" : "recipe.cook_photo.use_as_cover"} onClick={photo.toggleCover}>
              {photo.isCover ? t("recipe.cookPhoto.useOriginal") : t("recipe.cookPhoto.useAsCover")}
            </Button>
            <IconButton label={t("recipeEditor.photo.replace")} trackId="recipe.cook_photo.replace" icon={<Camera aria-hidden className="h-[18px] w-[18px]" />} onClick={photo.pick} />
            <IconButton label={t("recipeEditor.photo.remove")} trackId="recipe.cook_photo.remove" icon={<Trash2 aria-hidden className="h-[18px] w-[18px]" />} onClick={() => setRemoving(true)} />
          </div>
        )}
      </div>
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={t("recipe.cookPhoto.removeTitle")}
        description={t("recipe.cookPhoto.removeBody")}
        confirmLabel={t("recipeEditor.photo.remove")}
        onConfirm={photo.remove}
        trackId="recipe.cook_photo.remove_confirm"
      />
    </section>
  );
}

function ShareButton({ photo, trackId, className }: { photo: CookPhoto; trackId: string; className?: string }) {
  const { t } = useTranslation();
  return (
    <Button variant="outline" size="sm" className={className} trackId={trackId} aria-haspopup="dialog" onClick={photo.share}>
      <Share aria-hidden className="h-4 w-4" />
      {t("recipe.share")}
    </Button>
  );
}

/** "Add a photo of yours" in the dialog that opens after cooking. `done`: one was added since. */
export function CookPhotoOffer({ photo, done }: { photo: CookPhoto; done: boolean }) {
  const { t } = useTranslation();
  if (photo.saving) return <Spinner label={t("recipe.cookPhoto.saving")} className="min-h-11 justify-center text-sm" />;
  if (done && photo.url) {
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-element p-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo.url} alt="" className="h-14 w-14 rounded-xl object-cover" />
        <p role="status" className="min-w-0 flex-1 text-[15px] font-semibold text-text">
          {t("recipe.cookPhoto.saved")}
        </p>
        <ShareButton photo={photo} trackId="cooked_note.share_photo" className="pointer-coarse:h-11" />
      </div>
    );
  }
  return (
    <Button variant="secondary" className="w-full" trackId="cooked_note.add_photo" onClick={photo.pick}>
      <Camera aria-hidden className="h-[18px] w-[18px]" />
      {t("recipe.cookPhoto.add")}
    </Button>
  );
}
