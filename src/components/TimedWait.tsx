import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import Svg, { Circle, Path } from 'react-native-svg';

import {
  countdownSeconds,
  importEtaAt,
  NO_STAGE,
  nextStageMark,
  PROGRESS_AT_COUNTDOWN_END,
  PROGRESS_CEILING,
  SNAP_TIMINGS,
  snapEtaText,
  snapProgressAt,
  snapStatusKeyAt,
  stageProgressAt,
  stageTarget,
  withTranslation,
  type ImportStage,
  type ImportStep,
  type SnapStatusLine,
  type SnapTimingKind,
} from '@shared/lib/snapProgress';

import { CookieMark } from '@/components/CookieMark';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { KitIcon, Radii } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce } from '@/lib/a11y';

/** How often the countdown and the status line update. The ring runs on its own (below). */
const TICK_MS = 250;
const RING_SIZE = 168;
const RADIUS = 44;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const STEP_SIZE = 24;
/** Longer than the check's line, which is about 20 units. */
const CHECK_LENGTH = 22;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);

type TimedWaitProps = {
  /** Which timing the ring and the countdown follow (shared/lib/snapProgress.ts). */
  kind: SnapTimingKind;
  /** What Pinch says it is doing, in order; the last one stays. */
  lines: SnapStatusLine[];
  /**
   * The stage the job reports and its steps, shown instead of the lines (PIN-200). Left out, the wait follows the
   * estimate. `translation`: the recipe is being translated as well, between these two languages (PIN-252).
   */
  steps?: { stage: ImportStage | null; list: ImportStep[]; translation?: { from: string; to: string } };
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
 * the cookie, what Pinch is doing (a line, or steps ticked off one by one), and the time left. The ring follows the stages the job
 * reports (`steps`), or else how long this kind of job usually takes, as the countdown always does. Used by the Snap
 * wait and the remix wait.
 */
export function TimedWait({ kind, lines, steps, startedAt, style, children }: TimedWaitProps) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [started] = useState(() => startedAt ?? Date.now());
  const [elapsed, setElapsed] = useState(() => Math.max(0, (Date.now() - started) / 1000));

  const [mark, setMark] = useState(NO_STAGE);
  const stage = steps?.stage;
  let marked = steps?.translation ? withTranslation(kind, mark, elapsed) : mark;
  if (stage && stage !== marked.stage) marked = nextStageMark(kind, marked, stage, elapsed);
  if (marked !== mark) setMark(marked);

  const progress = stageProgressAt(kind, mark, elapsed);
  const lineKey = steps?.list.find((step) => step.state === 'now')?.key ?? snapStatusKeyAt(lines, progress);
  const currentLine = t(lineKey);
  const eta = snapEtaText(importEtaAt(kind, mark, elapsed), t);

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

  // The ring is one animation on the UI thread, set once per wait: to the end of the countdown, then a slow creep. It
  // used to step every JS tick, and froze whenever React Native's timers stalled (iOS, 4 Dec 2026, PIN-204).
  useEffect(() => {
    if (mark.stage !== null) {
      // On to this stage's part of the ring, then easing towards its end and waiting there.
      const { to, seconds } = stageTarget(kind, { ...mark, stage: mark.stage });
      fill.value = withSequence(
        withTiming(mark.from, { duration: 250 }),
        withTiming(Math.max(mark.from, to), { duration: seconds * 4000, easing: Easing.out(Easing.exp) }),
      );
      return;
    }
    const elapsedNow = Math.max(0, (Date.now() - started) / 1000);
    const remainingMs = (countdownSeconds(kind) - elapsedNow) * 1000;
    const { usual, slow } = SNAP_TIMINGS[kind];
    const creep = withTiming(PROGRESS_CEILING, { duration: (slow - usual) * 3000, easing: Easing.out(Easing.exp) });
    fill.value = snapProgressAt(kind, elapsedNow);
    fill.value =
      remainingMs > 0
        ? withSequence(
            withTiming(PROGRESS_AT_COUNTDOWN_END, { duration: remainingMs, easing: Easing.out(Easing.poly(1.3)) }),
            creep,
          )
        : creep;
  }, [fill, kind, mark, started]);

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
        {steps ? (
          <StepList steps={steps.list} translation={steps.translation} />
        ) : (
          <Animated.View
            key={lineKey}
            entering={reduceMotion ? FadeIn.duration(160) : FadeInDown.springify().damping(18)}
            exiting={FadeOut.duration(160)}
          >
            <Text variant="h2" align="center">
              {currentLine}
            </Text>
          </Animated.View>
        )}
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

/**
 * The check of a step that was just done: the circle pops, the check draws itself and one ring spreads out. The same
 * timing as the web's (`step-*` in web/app/globals.css). With reduced motion it is simply there.
 */
function StepTick() {
  const { colors } = useThemePreference();
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(reduceMotion ? 1 : 0.4);
  const drawn = useSharedValue(reduceMotion ? 1 : 0);
  const ripple = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) return;
    const out = Easing.out(Easing.quad);
    scale.value = withSequence(
      withTiming(1.22, { duration: 205, easing: out }),
      withTiming(0.95, { duration: 125, easing: out }),
      withTiming(1, { duration: 130, easing: out }),
    );
    drawn.value = withDelay(140, withTiming(1, { duration: 260, easing: out }));
    ripple.value = withDelay(90, withTiming(1, { duration: 620, easing: out }));
  }, [drawn, reduceMotion, ripple, scale]);

  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const rippleStyle = useAnimatedStyle(() => ({
    opacity: ripple.value === 0 ? 0 : interpolate(ripple.value, [0, 1], [0.45, 0]),
    transform: [{ scale: interpolate(ripple.value, [0, 1], [1, 2.1]) }],
  }));
  const checkProps = useAnimatedProps(() => ({ strokeDashoffset: CHECK_LENGTH * (1 - drawn.value) }));
  const circle = { width: STEP_SIZE, height: STEP_SIZE, borderRadius: STEP_SIZE / 2, backgroundColor: colors.primary };

  return (
    <View style={{ width: STEP_SIZE, height: STEP_SIZE }}>
      <Animated.View style={[circle, { position: 'absolute' }, rippleStyle]} />
      <Animated.View style={[circle, { alignItems: 'center', justifyContent: 'center' }, popStyle]}>
        <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
          <AnimatedPath
            d="M5 12.5l4.5 4.5L19 7.5"
            stroke={colors.onPrimary}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={`${CHECK_LENGTH} ${CHECK_LENGTH}`}
            animatedProps={checkProps}
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

/** The two languages of a translation, by name: "English → Hebrew". Nothing for a language the app has no name for. */
function TranslationLanguages({ from, to }: { from: string; to: string }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const source = t(`languages.${from}`, { defaultValue: '' });
  const target = t(`languages.${to}`, { defaultValue: '' });
  if (!source || !target) return null;
  return (
    <View
      testID="snap-translation"
      style={{
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        borderRadius: Radii.inner,
        backgroundColor: colors.backgroundElement,
        paddingHorizontal: 10,
        paddingVertical: 3,
      }}
    >
      <Text variant="caption" weight="medium" tone="muted">
        {source}
      </Text>
      <KitIcon icon="arrow-forward" size={12} color={colors.textSecondary} directional />
      <Text variant="caption" weight="medium">
        {target}
      </Text>
    </View>
  );
}

/**
 * The steps of an import: done ones ticked, the one under way in bold. The tile's label says it to screen readers. The
 * translating step says which languages.
 */
function StepList({ steps, translation }: { steps: ImportStep[]; translation?: { from: string; to: string } }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  return (
    <View style={{ alignSelf: 'center', maxWidth: '100%', gap: 12, marginBottom: 8 }}>
      {steps.map(({ key, state }) => (
        <Animated.View key={key} entering={FadeIn.duration(160)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {state === 'done' ? (
            <StepTick />
          ) : (
            <View
              style={{
                width: STEP_SIZE,
                height: STEP_SIZE,
                borderRadius: STEP_SIZE / 2,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 2,
                borderColor: state === 'now' ? colors.primary : colors.border,
              }}
            >
              {state === 'now' ? (
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary }} />
              ) : null}
            </View>
          )}
          <View style={{ flexShrink: 1, gap: 4 }}>
            <Text
              variant="body"
              weight={state === 'now' ? 'semibold' : undefined}
              tone={state === 'now' ? undefined : 'muted'}
            >
              {t(key)}
            </Text>
            {translation && key === 'snap.stepTranslating' ? <TranslationLanguages {...translation} /> : null}
          </View>
        </Animated.View>
      ))}
    </View>
  );
}
