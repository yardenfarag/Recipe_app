import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Chip } from '@/components/ui/Chip';
import { IconButton } from '@/components/ui/IconButton';
import { Text } from '@/components/ui/Text';
import { HAIRLINE } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { MAX_TWEAKS, type KitchenProfile } from '@/lib/kitchenProfile';
import { tweakText } from '@shared/lib/madeYours';
import { TWEAK_CHIPS, toggleTweakChip, tweakChipIsBlocked, tweakChipIsOn, tweaksWithoutChip } from '@shared/lib/noteTweaks';

const capitalized = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/**
 * What the cook always changes ("less salt"): a few chips, and under them what Pinch learned from their notes that no
 * chip stands for. Shared by onboarding and Settings, next to AvoidListEditor.
 */
export function TweaksEditor({
  profile,
  onChange,
  title,
  hint,
  trackPrefix,
}: {
  profile: KitchenProfile;
  /** Saves the next profile. Called on every tap. */
  onChange: (next: KitchenProfile) => void;
  title: string;
  hint: string;
  /** Prefix for the admin Activity log ids, which never say which food was tapped. */
  trackPrefix: string;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const learned = tweaksWithoutChip(profile);

  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Text variant="h3">{title}</Text>
        <Text variant="caption" tone="muted">
          {hint}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {TWEAK_CHIPS.map((chip) => {
          const food = t(`avoid.tweakFoods.${chip.food}`);
          return (
            <Chip
              key={`${chip.kind}-${chip.food}`}
              size="sm"
              trackId={`${trackPrefix}.tweak.toggle`}
              selected={tweakChipIsOn(profile, chip)}
              disabled={tweakChipIsBlocked(profile, chip)}
              onPress={() => onChange(toggleTweakChip(profile, chip, food))}
            >
              {capitalized(tweakText({ kind: chip.kind, food }, t))}
            </Chip>
          );
        })}
      </View>
      {learned.length > 0 ? (
        <View>
          {learned.map((tweak, index) => {
            const name = tweakText(tweak, t);
            return (
              <View
                key={tweak.food}
                style={[
                  { flexDirection: 'row', alignItems: 'center', gap: 8 },
                  index > 0 ? { borderTopWidth: HAIRLINE, borderColor: colors.border } : null,
                ]}
              >
                <Text variant="bodySmall" style={{ flex: 1 }}>
                  {capitalized(name)}
                </Text>
                <IconButton
                  trackId={`${trackPrefix}.tweak.remove`}
                  icon="close"
                  iconSize={18}
                  label={t('madeYours.forget', { name })}
                  onPress={() => onChange({ ...profile, tweaks: profile.tweaks?.filter((other) => other !== tweak) })}
                />
              </View>
            );
          })}
        </View>
      ) : null}
      {(profile.tweaks?.length ?? 0) >= MAX_TWEAKS ? (
        <Text variant="caption" tone="muted">
          {t('avoid.limit', { count: MAX_TWEAKS })}
        </Text>
      ) : null}
    </View>
  );
}
