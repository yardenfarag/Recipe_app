import { useEffect, useState } from 'react';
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

import { Text, type TextProps } from '@/components/ui/Text';

/** The line across the old words, then the new ones coming in. */
const CHANGE_MS = 900;

/**
 * One change played once, when it first shows: `progress` draws the line through `CrossedOut`, then `arriving` brings
 * the new words in. Without `play`, or with reduced motion, it is simply done.
 */
export function useChangeMoment(play: boolean, delay: number) {
  const still = useReducedMotion() || !play;
  const progress = useSharedValue(still ? 1 : 0);

  useEffect(() => {
    if (still) progress.value = 1;
    else progress.value = withDelay(delay, withTiming(1, { duration: CHANGE_MS, easing: Easing.inOut(Easing.cubic) }));
    // Once, when it first shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const arriving = useAnimatedStyle(() => {
    const p = Math.min(1, Math.max(0, (progress.value - 0.5) * 2));
    return { opacity: p, transform: [{ translateY: (1 - p) * 8 }] };
  });

  return { progress, arriving };
}

/** Words with a line that draws across them in reading direction. One line, so the line crosses the words. */
export function CrossedOut({
  children,
  progress,
  color,
  variant = 'bodySmall',
}: {
  children: string;
  progress: SharedValue<number>;
  color: string;
  variant?: TextProps['variant'];
}) {
  const [width, setWidth] = useState(0);
  const line = useAnimatedStyle(() => ({ width: width * Math.min(1, progress.value * 2) }), [width]);
  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ flexShrink: 1, justifyContent: 'center' }}>
      <Text variant={variant} tone="muted" numberOfLines={1}>
        {children}
      </Text>
      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', start: 0, height: 1.5, borderRadius: 1, backgroundColor: color }, line]}
      />
    </View>
  );
}
