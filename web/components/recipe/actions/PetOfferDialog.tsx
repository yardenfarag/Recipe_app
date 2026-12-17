"use client";

import { useRef } from "react";
import { useTranslation } from "react-i18next";

import type { PetKey } from "@shared/lib/petFoods";
import { cleanPets } from "@shared/lib/pets";
import { showToast } from "@shared/lib/toast";

import { ConfirmDialog } from "@/components/ui/Dialog";
import { rememberPetOffer } from "@/lib/recipe/petOffer";
import { changeKitchen } from "@/lib/settings/kitchenMemory";

/**
 * "Want a warning when a recipe has food that is bad for dogs?", after a dog-friendly remix was saved (PIN-241). Yes puts
 * the pet in the kitchen profile; anything else is a no. It isn't asked again in this browser, unless saving a yes failed.
 */
export function PetOfferDialog({ pet, open, userId, onClose }: { pet: PetKey | null; open: boolean; userId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const saidYes = useRef(false);
  if (!pet) return null;

  async function warnMe() {
    if (!pet) return;
    saidYes.current = true;
    try {
      await changeKitchen(userId, (profile) => ({ ...profile, pets: cleanPets([...(profile.pets ?? []), pet]) }));
      rememberPetOffer(userId, pet);
      showToast(t("pets.offerDone", { settings: t("settings.recipePreferences") }));
    } catch {
      showToast(t("pets.saveFailed"), "error");
    }
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        if (!saidYes.current) rememberPetOffer(userId, pet);
        saidYes.current = false;
        onClose();
      }}
      title={t(`pets.offerTitle.${pet}`)}
      description={t("pets.settingHint")}
      confirmLabel={t("pets.offerYes")}
      cancelLabel={t("pets.offerNo")}
      confirmVariant="primary"
      onConfirm={warnMe}
      trackId="recipe.pet_offer"
    />
  );
}
