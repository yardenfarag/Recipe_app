import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { Text } from '@/components/ui/Text';
import { KitIcon } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { swapReasonText, swapSpoken, type Swap } from '@shared/lib/madeYours';

/** From one swap to the next. */
const SWAP_EVERY_MS = 620;
/** The line across the old name, then the new one coming in. */
const SWAP_MS = 900;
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
  const still = useReducedMotion() || !play;
  const progress = useSharedValue(still ? 1 : 0);

  useEffect(() => {
    if (still) progress.value = 1;
    else progress.value = withDelay(delay, withTiming(1, { duration: SWAP_MS, easing: Easing.inOut(Easing.cubic) }));
    // Once, when it first shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const arriving = useAnimatedStyle(() => {
    const p = Math.min(1, Math.max(0, (progress.value - 0.5) * 2));
    return { opacity: p, transform: [{ translateY: (1 - p) * 8 }] };
  });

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

/** A name with a line that draws across it in reading direction. One line, so the line crosses the words. */
function CrossedOut({ children, progress, color }: { children: string; progress: SharedValue<number>; color: string }) {
  const [width, setWidth] = useState(0);
  const line = useAnimatedStyle(() => ({ width: width * Math.min(1, progress.value * 2) }), [width]);
  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ flexShrink: 1, justifyContent: 'center' }}>
      <Text variant="bodySmall" tone="muted" numberOfLines={1}>
        {children}
      </Text>
      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', start: 0, height: 1.5, borderRadius: 1, backgroundColor: color }, line]}
      />
    </View>
  );
}
