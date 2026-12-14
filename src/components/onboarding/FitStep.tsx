import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { SwapMoment } from '@/components/recipe/SwapMoment';
import { Text } from '@/components/ui/Text';
import { Tile, TileBadge } from '@/components/ui/Tile';
import { HAIRLINE, KitIcon } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import type { KitchenProfile } from '@shared/lib/kitchenProfile';
import { sampleRecipe, type SampleRow } from '@shared/lib/sampleRecipe';

/** When the first swap starts, once the card has settled. */
const FIRST_SWAP_MS = 700;

/**
 * "Make every recipe yours?": a sample recipe changes to fit the answers they just gave, then they choose whether Pinch
 * does it to every new recipe or asks each time. Nothing is chosen for them.
 */
export function FitStep({ profile, choice, onChoose }: { profile: KitchenProfile; choice: boolean | null; onChoose: (always: boolean) => void }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const reduceMotion = useReducedMotion();
  const rows = sampleRecipe(profile);
  const name = (food: SampleRow['food']) => t(`sampleRecipe.foods.${food}`);
  let changed = 0;

  return (
    <View style={{ gap: 20 }}>
      <Animated.View entering={reduceMotion ? undefined : FadeInDown.duration(420)}>
        <Tile padding={20} style={{ gap: 12 }} testID="sample-recipe">
          <Text variant="h3">{t('sampleRecipe.title')}</Text>
          <View>
            {rows.map((row, index) => (
              <View
                key={row.food}
                style={{ minHeight: 40, justifyContent: 'center', paddingVertical: 8, borderTopWidth: index > 0 ? HAIRLINE : 0, borderColor: colors.border }}
              >
                {row.because ? (
                  <SwapMoment
                    play
                    delay={FIRST_SWAP_MS + changed++ * 620}
                    swaps={[{ from: name(row.food), to: row.to ? name(row.to) : null, because: row.because }]}
                  />
                ) : (
                  <Text variant="bodySmall">{name(row.food)}</Text>
                )}
              </View>
            ))}
          </View>
          {rows.some((row) => row.because) ? null : (
            <Text variant="caption" tone="muted">
              {t('onboarding.fitNothing')}
            </Text>
          )}
        </Tile>
      </Animated.View>

      <View accessibilityRole="radiogroup" accessibilityLabel={t('onboarding.fitTitle')} style={{ gap: 10 }}>
        <Choice
          label={t('onboarding.fitAlways')}
          hint={t('onboarding.fitAlwaysHint')}
          badge={t('onboarding.recommended')}
          checked={choice === true}
          trackId="onboarding.fit.always"
          onPress={() => onChoose(true)}
        />
        <Choice
          label={t('onboarding.fitAsk')}
          hint={t('onboarding.fitAskHint')}
          checked={choice === false}
          trackId="onboarding.fit.ask"
          onPress={() => onChoose(false)}
        />
      </View>
    </View>
  );
}

function Choice({
  label,
  hint,
  badge,
  checked,
  trackId,
  onPress,
}: {
  label: string;
  hint: string;
  badge?: string;
  checked: boolean;
  trackId: string;
  onPress: () => void;
}) {
  const { colors } = useThemePreference();
  return (
    <Tile
      size="md"
      trackId={trackId}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked }}
      accessibilityLabel={[label, badge].filter(Boolean).join(', ')}
      accessibilityHint={hint}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 18,
        paddingVertical: 16,
        borderColor: checked ? colors.primary : colors.border,
        backgroundColor: checked ? colors.primarySoft : colors.surface,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        {badge ? <TileBadge>{badge}</TileBadge> : null}
        <Text weight="semibold">{label}</Text>
        <Text variant="caption" tone="muted">
          {hint}
        </Text>
      </View>
      <KitIcon icon={checked ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={checked ? colors.primaryText : colors.textSecondary} />
    </Tile>
  );
}
