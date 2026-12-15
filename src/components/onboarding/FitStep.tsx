import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { CrossedOut, useChangeMoment } from '@/components/recipe/CrossedOut';
import { SwapMoment } from '@/components/recipe/SwapMoment';
import { Text } from '@/components/ui/Text';
import { Tile, TileBadge } from '@/components/ui/Tile';
import { HAIRLINE, KitIcon, Radii } from '@/components/ui/tokens';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useMeasurementPreference } from '@/hooks/useMeasurementPreference';
import { useThemePreference } from '@/hooks/useThemePreference';
import { useUnitSystemPreference } from '@/hooks/useUnitSystemPreference';
import { keepMixedNumbers } from '@shared/lib/bidi';
import { resolveCulinaryLanguage } from '@shared/lib/culinaryUnits';
import { hasSomethingToFit, type KitchenProfile } from '@shared/lib/kitchenProfile';
import { madeYoursLine, madeYoursText } from '@shared/lib/madeYours';
import { fitSampleRecipe, type SampleLine, type SampleRow } from '@shared/lib/sampleRecipe';

/** The amounts change together once the card has settled, then the ingredients one by one. */
const AMOUNTS_MS = 700;
const FIRST_SWAP_MS = 1600;
const SWAP_EVERY_MS = 620;
/** Wide enough for "240 ml" or "¼ cup" on one line. */
const AMOUNT_WIDTH = 92;

/**
 * A sample recipe changes to fit the answers they just gave: the amounts for their table and in their measures, and the
 * ingredients that don't suit them. With a diet or an avoid list they then choose whether Pinch does it to every new
 * recipe or asks each time ("Make every recipe yours?"). Nothing is chosen for them.
 */
export function FitStep({ profile, choice, onChoose }: { profile: KitchenProfile; choice: boolean | null; onChoose: (always: boolean) => void }) {
  const reduceMotion = useReducedMotion();
  return (
    <View style={{ gap: 20 }}>
      <Animated.View entering={reduceMotion ? undefined : FadeInDown.duration(420)}>
        <SampleCard profile={profile} />
      </Animated.View>
      {hasSomethingToFit(profile) ? <FitChoices choice={choice} onChoose={onChoose} /> : null}
    </View>
  );
}

function SampleCard({ profile }: { profile: KitchenProfile }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { language } = useLanguagePreference();
  const { system } = useMeasurementPreference();
  const { units } = useUnitSystemPreference();
  const name = (food: SampleRow['food']) => t(`sampleRecipe.foods.${food}`);
  const { lines, posted, mine } = fitSampleRecipe(profile, { system, units, language: resolveCulinaryLanguage(language), name });
  const swapped = lines.filter((line) => line.because);

  return (
    <Tile padding={20} style={{ gap: 12 }} testID="sample-recipe">
      <View style={{ gap: 2 }}>
        <Text variant="h3">{t('sampleRecipe.title')}</Text>
        <Text variant="caption" tone="muted">
          {t('sampleRecipe.posted', { line: posted.map((item) => madeYoursText(item, t)).join(' · ') })}
        </Text>
      </View>
      {/* As the "Made yours" line looks under a recipe's title. */}
      <View
        accessible
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          borderRadius: Radii.inner,
          paddingHorizontal: 14,
          paddingVertical: 10,
          backgroundColor: colors.primarySoft,
        }}
      >
        <KitIcon icon="sparkles" size={18} color={colors.primaryText} />
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text variant="caption" weight="semibold" tone="primary">
            {t('madeYours.title')}
          </Text>
          <Text variant="bodySmall">{madeYoursLine(mine, t)}</Text>
        </View>
      </View>
      <View>
        {lines.map((line, index) => {
          const delay = line.because ? FIRST_SWAP_MS + swapped.indexOf(line) * SWAP_EVERY_MS : AMOUNTS_MS;
          const from = name(line.food);
          return (
            <View
              key={line.food}
              // A swap says its own sentence; any other row is read as one: "Penne: 2 cups (was 400 g)".
              accessible={!line.because}
              accessibilityLabel={
                line.because
                  ? undefined
                  : line.amount === line.posted
                    ? `${from}: ${line.posted}`
                    : t('sampleRecipe.amountWas', { food: from, amount: line.amount, posted: line.posted })
              }
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 52,
                paddingVertical: 8,
                borderTopWidth: index > 0 ? HAIRLINE : 0,
                borderColor: colors.border,
              }}
            >
              <SampleAmount line={line} delay={delay} />
              <View style={{ flex: 1, minWidth: 0 }}>
                {line.because ? (
                  <SwapMoment play delay={delay} swaps={[{ from, to: line.to ? name(line.to) : null, because: line.because }]} />
                ) : (
                  <Text variant="bodySmall">{from}</Text>
                )}
              </View>
            </View>
          );
        })}
      </View>
      {swapped.length === 0 && hasSomethingToFit(profile) ? (
        <Text variant="caption" tone="muted">
          {t('onboarding.fitNothing')}
        </Text>
      ) : null}
    </Tile>
  );
}

/** The amount as posted, crossed out, over the cook's. Just the amount when it didn't change. */
function SampleAmount({ line, delay }: { line: SampleLine; delay: number }) {
  const { colors } = useThemePreference();
  const { progress, arriving } = useChangeMoment(true, delay);
  const same = line.amount === line.posted;
  return (
    <View style={{ width: AMOUNT_WIDTH, alignItems: 'flex-start' }}>
      {same ? null : (
        <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ maxWidth: '100%' }}>
          <CrossedOut progress={progress} color={colors.textSecondary} variant="caption">
            {keepMixedNumbers(line.posted)}
          </CrossedOut>
        </View>
      )}
      {line.amount ? (
        <Animated.View style={same ? undefined : arriving}>
          <Text variant="bodySmall" weight="bold" tone="primary">
            {keepMixedNumbers(line.amount)}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

function FitChoices({ choice, onChoose }: { choice: boolean | null; onChoose: (always: boolean) => void }) {
  const { t } = useTranslation();
  return (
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
