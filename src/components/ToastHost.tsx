import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { MIN_TOUCH, Radii } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce } from '@/lib/a11y';
import { haptics } from '@/lib/haptics';
import { useToastClearance } from '@/lib/toastClearance';
import { hideToast, subscribeToast, type ToastMessage } from '@shared/lib/toast';

/**
 * Renders `showToast()` messages: a compact rounded tile at the bottom of the screen that fades in and out on its
 * own. Mounted once in the root layout. A toast with an action gets a button, the one part of it that takes taps. Colours are inverted from the page (the text colour as the fill, the surface
 * colour for the words), so it stands out without a backdrop or a shadow; the icon carries success or failure, as on
 * the web.
 */
export function ToastHost() {
  const { colors } = useThemePreference();
  const insets = useSafeAreaInsets();
  const clearance = useToastClearance();
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(
    () =>
      subscribeToast((next) => {
        if (next) {
          setToast(next);
          announce(next.text);
          if (next.icon === 'error') haptics.error();
          Animated.timing(progress, {
            toValue: 1,
            duration: 180,
            useNativeDriver: true,
          }).start();
        } else {
          Animated.timing(progress, {
            toValue: 0,
            duration: 220,
            useNativeDriver: true,
          }).start(({ finished }) => {
            if (finished) setToast(null);
          });
        }
      }),
    [progress],
  );

  if (!toast) return null;
  const { action } = toast;

  return (
    <View
      pointerEvents={action ? 'box-none' : 'none'}
      style={{
        position: 'absolute',
        start: 16,
        end: 16,
        // Above the recipe page's fixed bar, which reports its height; its top is a fade, so the two don't touch.
        bottom: Math.max(insets.bottom + 32, clearance),
        alignItems: 'center',
        zIndex: 1000,
      }}
    >
      <Animated.View
        pointerEvents={action ? 'box-none' : 'none'}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={{
          opacity: progress,
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          maxWidth: 420,
          minHeight: 48,
          paddingVertical: 12,
          paddingHorizontal: 18,
          borderRadius: Radii.inner,
          backgroundColor: colors.text,
        }}
      >
        <Ionicons
          name={
            toast.icon === 'success'
              ? 'checkmark-circle'
              : toast.icon === 'error'
                ? 'alert-circle'
                : 'information-circle'
          }
          size={20}
          color={colors.surface}
        />
        <Text variant="bodySmall" weight="semibold" color={colors.surface} numberOfLines={2} style={{ flexShrink: 1 }}>
          {toast.text}
        </Text>
        {action ? (
          <Pressable
            trackId="toast.action"
            accessibilityRole="button"
            onPress={() => {
              hideToast();
              action.onPress();
            }}
            // 44 tall to press, without making the toast taller.
            style={{ minHeight: MIN_TOUCH, marginVertical: -12, paddingHorizontal: 6, justifyContent: 'center' }}
          >
            <Text variant="bodySmall" weight="bold" color={colors.surface} style={{ textDecorationLine: 'underline' }}>
              {action.label}
            </Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}
