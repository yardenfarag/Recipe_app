import { useEffect, type ReactNode } from 'react';
import { View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useThemePreference } from '@/hooks/useThemePreference';

/**
 * One grey shape of a skeleton: a photo, a button, a line of text. Put it inside a `<SkeletonGroup>`.
 *
 *   <Skeleton height={20} width="60%" />
 *   <Skeleton style={{ aspectRatio: 1 }} radius={18} />
 */
export function Skeleton({
  width,
  height,
  radius = 8,
  style,
}: {
  width?: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useThemePreference();
  return <View style={[{ width, height, borderRadius: radius, backgroundColor: colors.backgroundElement }, style]} />;
}

/**
 * The grey outline of a page while its first data loads (PIN-198), in the shape of what is coming, so nothing jumps
 * when it arrives. Pulses gently; still when the phone asks for reduced motion. Read out once, as `label`.
 *
 *   <SkeletonGroup label={t('a11y.loadingRecipes')}><Skeleton height={20} /></SkeletonGroup>
 */
export function SkeletonGroup({
  label,
  children,
  style,
}: {
  label: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) return;
    pulse.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(pulse);
  }, [pulse, reduceMotion]);

  const fade = useAnimatedStyle(() => ({ opacity: interpolate(pulse.value, [0, 1], [1, 0.55]) }));

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      style={style}
    >
      <Animated.View importantForAccessibility="no-hide-descendants" style={fade}>
        {children}
      </Animated.View>
    </View>
  );
}
