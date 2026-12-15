import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { CrossedOut, useChangeMoment } from '@/components/recipe/CrossedOut';
import { Text } from '@/components/ui/Text';
import { KitIcon } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { swapReasonText, swapSpoken, type Swap } from '@shared/lib/madeYours';

/** From one swap to the next. */
const SWAP_EVERY_MS = 620;
const MAX_SHOWN = 3;

/**
 * The swaps, one after another: "Heavy cream" is crossed out and "Coconut milk" comes in, with why underneath. Plays
 * once, when `play` first turns on; without it, with reduced motion, or in the sheet, it is simply there.
 */
export function SwapMoment({ swaps, play = false, delay = 0, all = false }: { swaps: Swap[]; play?: boolean; delay?: number; all?: boolean }) {
  return (
    <View style={{ gap: 10 }}>
      {(all ? swaps : swaps.slice(0, MAX_SHOWN)).map((swap, index) => (
        <SwapLine key={`${swap.from}-${index}`} swap={swap} play={play} delay={delay + index * SWAP_EVERY_MS} />
      ))}
    </View>
  );
}

function SwapLine({ swap, play, delay }: { swap: Swap; play: boolean; delay: number }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { progress, arriving } = useChangeMoment(play, delay);

  return (
    <View accessible accessibilityLabel={swapSpoken(swap, t)} style={{ gap: 2 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 2 }}>
        <CrossedOut progress={progress} color={colors.textSecondary}>
          {swap.from}
        </CrossedOut>
        <Animated.View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }, arriving]}>
          {swap.to ? <KitIcon icon="arrow-forward" size={14} color={colors.primaryText} /> : null}
          <Text variant="bodySmall" weight="semibold" tone={swap.to ? undefined : 'muted'} style={{ flexShrink: 1 }}>
            {swap.to ?? t('madeYours.leftOut')}
          </Text>
        </Animated.View>
      </View>
      {swap.because ? (
        <Animated.View style={arriving}>
          <Text variant="caption" tone="muted">
            {swapReasonText(swap.because, t)}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
}
