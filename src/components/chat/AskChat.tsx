import { useEffect, useId, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { useThemePreference } from '@/hooks/useThemePreference';
import { ASSISTANT_NAME } from '@shared/constants/assistant';
import { ASSISTANT_MARK } from '@shared/constants/assistantMark';

const FACES = {
  sm: { box: 24, radius: 8, mark: 18 },
  md: { box: 32, radius: 10, mark: 24 },
  lg: { box: 40, radius: 12, mark: 30 },
} as const;

/**
 * Pinchat's mark: a speech bubble with the Pinch cookie inside and two sparks at its open corner. Decorative: the name
 * is always beside it.
 */
export function ChatMark({ size = 20, color, part = 'all' }: { size?: number; color: string; part?: 'all' | 'bubble' | 'sparks' }) {
  return (
    <Svg width={size} height={size} viewBox={ASSISTANT_MARK.viewBox} fill="none" accessible={false} importantForAccessibility="no-hide-descendants">
      {part !== 'sparks' ? (
        <Path
          d={ASSISTANT_MARK.bubble}
          stroke={color}
          strokeWidth={ASSISTANT_MARK.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      ) : null}
      {part !== 'sparks' ? <Path d={ASSISTANT_MARK.cookie} fill={color} fillRule="evenodd" /> : null}
      {part !== 'bubble' ? <Path d={ASSISTANT_MARK.spark} fill={color} /> : null}
      {part !== 'bubble' ? <Path d={ASSISTANT_MARK.glint} fill={color} /> : null}
    </Svg>
  );
}

/** The sparks dim and come back three times when the mark appears; still when less motion is asked for. */
function useTwinkle(): Animated.Value {
  const glow = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let cancelled = false;
    let run: Animated.CompositeAnimation | null = null;
    const beat = (toValue: number) => Animated.timing(glow, { toValue, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    void Promise.resolve(AccessibilityInfo.isReduceMotionEnabled?.())
      .catch(() => true)
      .then((still) => {
        if (cancelled || still) return;
        run = Animated.sequence([Animated.delay(500), Animated.loop(Animated.sequence([beat(0.3), beat(1)]), { iterations: 3 })]);
        run.start();
      });
    return () => {
      cancelled = true;
      run?.stop();
    };
  }, [glow]);
  return glow;
}

/**
 * Pinchat's face: its mark on a tile that runs from the accent colour to the brand colour. The same one opens the
 * panel, heads it and answers in it.
 */
export function ChatFace({ size = 'md' }: { size?: keyof typeof FACES }) {
  const { colors } = useThemePreference();
  const face = FACES[size];
  const inset = (face.box - face.mark) / 2;
  // An id of letters and digits only, one per face on the screen.
  const gradient = `chat-face-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const glow = useTwinkle();
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: face.box, height: face.box }}>
      <Svg width={face.box} height={face.box}>
        <Defs>
          <LinearGradient id={gradient} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={colors.accent} />
            <Stop offset="1" stopColor={colors.primary} />
          </LinearGradient>
        </Defs>
        <Rect width={face.box} height={face.box} rx={face.radius} fill={`url(#${gradient})`} />
      </Svg>
      <View style={{ position: 'absolute', top: inset, left: inset }}>
        <ChatMark size={face.mark} color={colors.onPrimary} part="bubble" />
      </View>
      <Animated.View style={{ position: 'absolute', top: inset, left: inset, opacity: glow }}>
        <ChatMark size={face.mark} color={colors.onPrimary} part="sparks" />
      </Animated.View>
    </View>
  );
}

// The kit Button's heights, corners and type sizes, so it lines up with the buttons beside it.
const SIZES = {
  sm: { height: 44, radius: 12, start: 10, end: 14, gap: 8, fontSize: 14, face: 'sm' },
  md: { height: 48, radius: 14, start: 12, end: 18, gap: 8, fontSize: 15, face: 'sm' },
  lg: { height: 56, radius: 16, start: 14, end: 20, gap: 10, fontSize: 17, face: 'md' },
} as const;

/**
 * The way into Pinchat (PIN-245) where there is room for words. It has its own colour, the accent, so it is not lost
 * between "Start cooking" and the quiet buttons beside it; and it is named, not only a mark, because nobody would
 * guess a new thing from an icon.
 */
export function AskChatButton({
  onPress,
  trackId = 'recipe_chat.open',
  size = 'md',
  short = false,
  style,
}: {
  onPress: () => void;
  trackId?: string;
  size?: keyof typeof SIZES;
  /** "Ask", where there is no room for the name. Screen readers still hear the whole of it. */
  short?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const s = SIZES[size];
  return (
    <Pressable
      trackId={trackId}
      accessibilityRole="button"
      accessibilityLabel={t('recipeChat.openLong', { name: ASSISTANT_NAME })}
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          alignSelf: 'flex-start',
          gap: s.gap,
          minHeight: s.height,
          paddingStart: s.start,
          paddingEnd: s.end,
          borderRadius: s.radius,
          backgroundColor: colors.accentSoft,
          opacity: pressed ? 0.88 : 1,
        },
        style,
      ]}
    >
      <ChatFace size={s.face} />
      <Text
        weight="semibold"
        color={colors.accentText}
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
        style={{ fontSize: s.fontSize, lineHeight: Math.round(s.fontSize * 1.25) }}
      >
        {short ? t('recipeChat.openShort') : t('recipeChat.open', { name: ASSISTANT_NAME })}
      </Text>
    </Pressable>
  );
}

/**
 * "Ask" in the bar at the bottom of a recipe's page, next to "Start cooking": a tile with Pinchat's face and the word
 * under it, like a tab. Named, because a new thing isn't guessed from an icon, and narrow, because "Start cooking"
 * needs the room in every language.
 */
export function AskChatTile({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  return (
    <Pressable
      trackId="recipe_chat.open"
      accessibilityRole="button"
      accessibilityLabel={t('recipeChat.openLong', { name: ASSISTANT_NAME })}
      onPress={onPress}
      style={({ pressed }) => ({
        height: 56,
        minWidth: 56,
        paddingHorizontal: 12,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        borderRadius: 16,
        backgroundColor: colors.accentSoft,
        opacity: pressed ? 0.88 : 1,
      })}
    >
      <ChatFace size="sm" />
      <Text
        variant="caption"
        weight="semibold"
        color={colors.accentText}
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
        style={{ fontSize: 12, lineHeight: 15 }}
      >
        {t('recipeChat.openShort')}
      </Text>
    </Pressable>
  );
}
