"use client";

import { useRef } from "react";
import { useTranslation } from "react-i18next";

import { tweakKey, withTweak, type NoteTweak } from "@shared/lib/noteTweaks";
import { showToast } from "@shared/lib/toast";

import { ConfirmDialog } from "@/components/ui/Dialog";
import { declineTweak } from "@/lib/recipe/declinedTweaks";
import { changeKitchen } from "@/lib/settings/kitchenMemory";

const TITLES = { less: "madeYours.askLess", more: "madeYours.askMore", without: "madeYours.askWithout" } as const;

/**
 * "Always use less garlic?": the note just saved says what another recipe's note says too. Yes keeps it in the kitchen
 * profile, for every recipe; anything else is a no, and it isn't asked again in this browser.
 */
export function TweakDialog({ tweak, open, userId, onClose }: { tweak: NoteTweak | null; open: boolean; userId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const saidYes = useRef(false);
  if (!tweak) return null;

  async function remember() {
    if (!tweak) return;
    saidYes.current = true;
    try {
      await changeKitchen(userId, (profile) => withTweak(profile, tweak));
      showToast(t("madeYours.remembered"));
    } catch {
      showToast(t("madeYours.rememberFailed"), "error");
    }
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        if (!saidYes.current) declineTweak(userId, tweakKey(tweak));
        saidYes.current = false;
        onClose();
      }}
      title={t(TITLES[tweak.kind], { food: tweak.food })}
      description={t("madeYours.askBody")}
      confirmLabel={t("madeYours.askYes")}
      cancelLabel={t("madeYours.askNo")}
      confirmVariant="primary"
      onConfirm={remember}
      trackId="recipe.note_tweak"
    />
  );
}
