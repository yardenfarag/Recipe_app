import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import Svg, { Circle } from 'react-native-svg';

import {
  snapEtaAt,
  snapEtaText,
  snapProgressAt,
  snapStatusKeyAt,
  type SnapStatusLine,
  type SnapTimingKind,
} from '@shared/lib/snapProgress';

import { CookieMark } from '@/components/CookieMark';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce } from '@/lib/a11y';

/** How often the ring and the countdown move. The ring eases between steps, so it looks continuous. */
const TICK_MS = 250;
const RING_SIZE = 168;
const RADIUS = 44;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

type TimedWaitProps = {
  /** Which timing the ring and the countdown follow (shared/lib/snapProgress.ts). */
  kind: SnapTimingKind;
  /** What Pinch says it is doing, in order; the last one stays. */
  lines: SnapStatusLine[];
  /**
   * When the wait began (ms since the epoch). Leave it out to start when this mounts, as a Snap does; a remix the
   * cook left and came back to passes its own start, so the ring carries on where it was (PIN-204).
   */
  startedAt?: number;
  /** Laid over the tile's own style (a Snap fills the screen with `flex: 1`). */
  style?: StyleProp<ViewStyle>;
  /** Under the countdown, such as the link being read. */
  children?: ReactNode;
};

/**
 * The wait on one flat tile (Night Market, PIN-177; the web's SnapProgress): a ring in the brand colour filling around
 * the cookie, a line in Space Grotesk saying what Pinch is doing, and the time left. Nothing reports real progress,
 * so the ring and the countdown follow how long this kind of job usually takes. Used by the Snap wait and the remix
 * wait.
 */
export function TimedWait({ kind, lines, startedAt, style, children }: TimedWaitProps) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [started] = useState(() => startedAt ?? Date.now());
  const [elapsed, setElapsed] = useState(() => Math.max(0, (Date.now() - started) / 1000));

  const progress = snapProgressAt(kind, elapsed);
  const lineKey = snapStatusKeyAt(lines, progress);
  const currentLine = t(lineKey);
  const eta = snapEtaText(snapEtaAt(kind, elapsed), t);

  const fill = useSharedValue(progress);
  const breath = useSharedValue(0);

  useEffect(() => {
    const id = setInterval(() => setElapsed((Date.now() - started) / 1000), TICK_MS);
    return () => clearInterval(id);
  }, [started]);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => sub.remove();
  }, []);

  // The lines go in order and never loop, so each one is spoken once.
  useEffect(() => {
    announce(currentLine, { liveRegion: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineKey]);

  useEffect(() => {
    fill.value = withTiming(progress, { duration: TICK_MS, easing: Easing.linear });
  }, [fill, progress]);

  useEffect(() => {
    if (reduceMotion) {
      breath.value = 0;
      return;
    }
    breath.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [breath, reduceMotion]);

  const arcProps = useAnimatedProps(() => ({
    strokeDashoffset: CIRCUMFERENCE * (1 - fill.value),
  }));

  const cookieStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + breath.value * 0.06 }],
  }));

  return (
    <Tile
      style={[
        {
          alignItems: 'center',
          justifyContent: 'center',
          gap: 28,
          paddingHorizontal: 24,
          paddingVertical: 40,
        },
        style,
      ]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={currentLine}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100), text: eta }}
      accessibilityState={{ busy: true }}
    >
      <View
        style={{ width: RING_SIZE, height: RING_SIZE, alignItems: 'center', justifyContent: 'center' }}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        <Svg
          width={RING_SIZE}
          height={RING_SIZE}
          viewBox="0 0 100 100"
          style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}
        >
          <Circle cx={50} cy={50} r={RADIUS} fill="none" stroke={colors.backgroundElement} strokeWidth={6} />
          <AnimatedCircle
            cx={50}
            cy={50}
            r={RADIUS}
            fill="none"
            stroke={colors.primary}
            strokeWidth={6}
            strokeLinecap="round"
            strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
            animatedProps={arcProps}
          />
        </Svg>
        <Animated.View style={cookieStyle}>
          <CookieMark size={64} color={colors.primaryText} />
        </Animated.View>
      </View>

      <View style={{ alignSelf: 'stretch', gap: 6 }}>
        <Animated.View
          key={lineKey}
          entering={reduceMotion ? FadeIn.duration(160) : FadeInDown.springify().damping(18)}
          exiting={FadeOut.duration(160)}
        >
          <Text variant="h2" align="center">
            {currentLine}
          </Text>
        </Animated.View>
        <Text
          variant="bodySmall"
          tone="muted"
          align="center"
          style={{ minHeight: 22, fontVariant: ['tabular-nums'] }}
        >
          {eta}
        </Text>
      </View>

      {children}
    </Tile>
  );
}
