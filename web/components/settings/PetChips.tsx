"use client";

import { useTranslation } from "react-i18next";

import type { KitchenProfile } from "@shared/lib/kitchenProfile";
import { PET_KEYS } from "@shared/lib/petFoods";
import { togglePet } from "@shared/lib/pets";

import { ToggleChip } from "@/components/settings/controls";

/** Dog and Cat, on or off (PIN-241): recipes then say when they have food that is bad for them. In onboarding and in Settings. */
export function PetChips({
  profile,
  onChange,
  label,
  trackPrefix = "settings.kitchen",
}: {
  profile: KitchenProfile;
  onChange: (next: KitchenProfile) => void;
  /** What is being chosen, for screen readers. */
  label: string;
  /** Starts the activity-log ids of its buttons, as on AvoidListEditor. */
  trackPrefix?: string;
}) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {PET_KEYS.map((pet) => (
        <ToggleChip
          key={pet}
          pressed={profile.pets?.includes(pet) ?? false}
          onToggle={() => onChange({ ...profile, pets: togglePet(profile.pets, pet) })}
          trackId={`${trackPrefix}.pet.${pet}`}
        >
          {t(`pets.${pet}`)}
        </ToggleChip>
      ))}
    </div>
  );
}
