"use client";

import { X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { MAX_TWEAKS, type KitchenProfile } from "@shared/lib/kitchenProfile";
import { tweakText } from "@shared/lib/madeYours";
import { TWEAK_CHIPS, toggleTweakChip, tweakChipIsBlocked, tweakChipIsOn, tweaksWithoutChip } from "@shared/lib/noteTweaks";

import { SettingsCard, ToggleChip } from "@/components/settings/controls";
import { IconButton } from "@/components/ui/IconButton";

/**
 * What the cook always changes ("less salt"), the same as the phone's (src/components/TweaksEditor.tsx): a few chips,
 * and under them what Pinch learned from their notes that no chip stands for. In onboarding and in Settings.
 */
export function TweaksEditor({
  profile,
  onChange,
  title,
  hint,
  trackPrefix = "settings.kitchen",
  className,
}: {
  profile: KitchenProfile;
  onChange: (next: KitchenProfile) => void;
  title: string;
  hint: string;
  /** Starts the activity-log ids. They never say which food. */
  trackPrefix?: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const learned = tweaksWithoutChip(profile);

  return (
    <SettingsCard title={title} hint={hint} className={className}>
      <div role="group" aria-label={title} className="flex flex-wrap gap-2">
        {TWEAK_CHIPS.map((chip) => {
          const food = t(`avoid.tweakFoods.${chip.food}`);
          return (
            <ToggleChip
              key={`${chip.kind}-${chip.food}`}
              pressed={tweakChipIsOn(profile, chip)}
              disabled={tweakChipIsBlocked(profile, chip)}
              onToggle={() => onChange(toggleTweakChip(profile, chip, food))}
              trackId={`${trackPrefix}.tweak.toggle`}
            >
              <span className="first-letter:uppercase inline-block">{tweakText({ kind: chip.kind, food }, t)}</span>
            </ToggleChip>
          );
        })}
      </div>
      {learned.length > 0 ? (
        <ul className="mt-4 flex flex-col gap-2">
          {learned.map((tweak) => {
            const name = tweakText(tweak, t);
            return (
              <li key={tweak.food} className="flex min-h-14 items-center gap-3 rounded-2xl bg-element py-1.5 ps-4 pe-1.5">
                <span className="min-w-0 flex-1 text-[15px] text-text first-letter:uppercase">{name}</span>
                <IconButton
                  trackId={`${trackPrefix}.tweak.remove`}
                  onClick={() => onChange({ ...profile, tweaks: profile.tweaks?.filter((other) => other !== tweak) })}
                  label={t("madeYours.forget", { name })}
                  tooltip={false}
                  icon={<X aria-hidden className="h-[18px] w-[18px]" />}
                  className="hover:bg-selected hover:text-danger"
                />
              </li>
            );
          })}
        </ul>
      ) : null}
      {(profile.tweaks?.length ?? 0) >= MAX_TWEAKS ? <p className="mt-3 text-sm text-muted">{t("avoid.limit", { count: MAX_TWEAKS })}</p> : null}
    </SettingsCard>
  );
}
