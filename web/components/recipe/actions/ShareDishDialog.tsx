"use client";

import { Copy, Download, Link2, Send } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { dishPictureSpec } from "@shared/lib/picture/dishSpec";
import { pictureFileName } from "@shared/lib/picture/menuSpec";
import { showToast } from "@shared/lib/toast";

import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent } from "@/components/ui/Dialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/States";
import { captureRecipeShared, captureRecipeShareStarted } from "@/lib/analytics";
import { copyRecipeLink } from "@/lib/recipe/actions/share";
import { canSendPicture, copyPicture, downloadPicture, pageFonts, usePicture } from "@/lib/usePicture";

type Props = {
  recipeId: string;
  /** The name on the page, so in the language the cook reads it in. */
  dish: string;
  photo: string;
};

const never = () => () => undefined;

/**
 * A picture of what they cooked, to send to friends (PIN-219): their photo, the dish and Pinch. It is made in the
 * browser, and nothing leaves it before they send, download or copy it. The recipe link is copied on its own: a
 * picture can't hold one, and next to a text some apps turn a picture down.
 */
export function ShareDishDialog({ open, onClose, ...props }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent title={t("recipe.cookPhoto.shareTitle")} description={t("recipe.cookPhoto.shareHint")} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        {/* Mounted with the dialog: the picture is made when it opens. */}
        <Steps {...props} />
      </DialogContent>
    </Dialog>
  );
}

function Steps({ recipeId, dish, photo }: Props) {
  const { t } = useTranslation();
  const spec = useMemo(() => dishPictureSpec(dish, photo, pageFonts()), [dish, photo]);
  const { picture, failed, retry } = usePicture(spec);
  const canSend = useSyncExternalStore(never, canSendPicture, () => false);
  const [copying, setCopying] = useState(false);
  const name = pictureFileName(dish, "dish");

  useEffect(() => captureRecipeShareStarted("photo"), []);

  async function send() {
    if (!picture) return;
    try {
      await navigator.share({ files: [new File([picture.blob], name, { type: "image/png" })] });
      captureRecipeShared({ kind: "photo", outcome: "shared" });
    } catch {
      // Closed without sending.
    }
  }

  function download() {
    if (!picture) return;
    downloadPicture(picture.url, name);
    captureRecipeShared({ kind: "photo", outcome: "downloaded" });
  }

  async function copy() {
    if (!picture) return;
    const copied = await copyPicture(picture.blob);
    if (copied) captureRecipeShared({ kind: "photo", outcome: "copied" });
    showToast(t(copied ? "events.share.pictureCopied" : "events.share.copyFailed"), copied ? "success" : "error");
  }

  async function copyLink() {
    if (copying) return;
    setCopying(true);
    captureRecipeShareStarted("link");
    const copied = await copyRecipeLink(recipeId);
    setCopying(false);
    showToast(t(copied ? "recipe.linkCopied" : "events.share.copyFailed"), copied ? "success" : "error");
  }

  return (
    <div className="grid items-center gap-5 sm:grid-cols-[15rem_minmax(0,1fr)] sm:gap-7">
      {failed ? (
        <ErrorState title={t("events.share.pictureFailed")} trackId="recipe.share_dish.picture_error" onRetry={retry} className="py-4" />
      ) : picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={picture.url} alt={t("recipe.cookPhoto.pictureOf", { dish })} data-testid="dish-picture" className="mx-auto aspect-[9/16] w-full max-w-44 rounded-tile sm:max-w-none" />
      ) : (
        <div role="status">
          <span className="sr-only">{t("events.share.making")}</span>
          <Skeleton className="mx-auto aspect-[9/16] w-full max-w-44 rounded-tile sm:max-w-none" />
        </div>
      )}
      <div className="flex flex-col gap-2.5">
        {canSend ? (
          <Button size="lg" trackId="recipe.share_dish.send" disabled={!picture} onClick={() => void send()}>
            <Send aria-hidden className="h-5 w-5 rtl:-scale-x-100" />
            {t("recipe.cookPhoto.sendPicture")}
          </Button>
        ) : null}
        <Button size="lg" variant={canSend ? "outline" : "primary"} trackId="recipe.share_dish.download" disabled={!picture} onClick={download}>
          <Download aria-hidden className="h-5 w-5" />
          {t("events.share.download")}
        </Button>
        {canSend ? null : (
          <Button size="lg" variant="outline" trackId="recipe.share_dish.copy_picture" disabled={!picture} onClick={() => void copy()}>
            <Copy aria-hidden className="h-5 w-5" />
            {t("events.share.copyPicture")}
          </Button>
        )}
        <p className="mt-3 text-sm leading-relaxed text-muted">{t("recipe.cookPhoto.linkHint")}</p>
        <Button size="lg" variant="outline" trackId="recipe.share_dish.copy_link" busy={copying} onClick={() => void copyLink()}>
          {copying ? null : <Link2 aria-hidden className="h-5 w-5" />}
          {t("recipe.cookPhoto.copyLink")}
        </Button>
      </div>
    </div>
  );
}
