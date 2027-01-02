import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Easing, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from '@/components/ui/IconButton';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { Radii, usePhotoColors, withAlpha } from '@/components/ui/tokens';
import { useRtl } from '@/hooks/useRtl';
import { useThemePreference } from '@/hooks/useThemePreference';

/**
 * The ingredients over a step of cook mode (PIN-260). Cook mode is a window of its own, and a second window over it can
 * fail to show or close both on some phones, so this is drawn inside cook mode's, as Pinchat's panel is
 * (RecipeChatOverlay): a scrim and a panel that slides up. Cook mode stays as it was underneath: the same step, the
 * timer running, the screen awake. Only to look at, so nothing in the recipe changes while it is open.
 */
export function CookIngredientsPanel({
  open,
  onClose,
  makes,
  timer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** How much the amounts make: "4 servings". */
  makes: string;
  /** The running timer, kept in view under the list. */
  timer?: ReactNode;
  /** The list. */
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const photo = usePhotoColors();
  const { rtl } = useRtl();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [mounted, setMounted] = useState(false);
  const slide = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (open) setMounted(true);
  }, [open]);

  useEffect(() => {
    if (!mounted) return;
    const animation = Animated.timing(slide, {
      toValue: open ? 1 : 0,
      duration: open ? 280 : 200,
      easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished && !open) setMounted(false);
    });
    return () => animation.stop();
  }, [open, mounted, slide]);

  if (!mounted) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={open ? 'auto' : 'none'} testID="cook-ingredients">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(photo.scrim, 0.55), opacity: slide }]}>
        {/* The close button in the panel is the one a screen reader uses. */}
        <Pressable
          trackId="cook_mode.ingredients.scrim.close"
          onPress={onClose}
          accessible={false}
          importantForAccessibility="no"
          style={{ flex: 1 }}
        />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        style={{
          position: 'absolute',
          // Enough of the step above it to tap on.
          top: insets.top + 72,
          bottom: 0,
          left: 0,
          right: 0,
          paddingBottom: insets.bottom,
          borderTopLeftRadius: Radii.tile,
          borderTopRightRadius: Radii.tile,
          overflow: 'hidden',
          backgroundColor: colors.background,
          direction: rtl ? 'rtl' : 'ltr',
          transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }],
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingStart: 20, paddingEnd: 12, paddingTop: 16, paddingBottom: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="h3" accessibilityRole="header">
              {t('recipe.ingredients')}
            </Text>
            <Text variant="bodySmall" tone="muted">
              {makes}
            </Text>
          </View>
          <IconButton
            variant="tile"
            icon="close"
            label={t('common.close')}
            trackId="cook_mode.ingredients.close"
            onPress={onClose}
            style={{ width: 52, height: 52 }}
          />
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 20, paddingTop: 4, paddingBottom: 24 }}>
          {children}
        </ScrollView>
        {timer ? <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>{timer}</View> : null}
      </Animated.View>
    </View>
  );
}
