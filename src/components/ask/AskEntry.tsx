import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { HAIRLINE, MIN_TOUCH } from '@/components/ui/tokens';
import { useAskPinchVisible } from '@/hooks/useAskPinch';
import { useRtl } from '@/hooks/useRtl';
import { useThemePreference } from '@/hooks/useThemePreference';

/** Ask Pinch's way in from the Add tab (PIN-65): opens its screen. Nothing for cooks who don't have Ask yet. */
export function AskEntry() {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { chevronForward } = useRtl();
  if (!useAskPinchVisible()) return null;
  return (
    <Pressable
      trackId="ask.snap.open"
      testID="ask-entry"
      accessibilityRole="button"
      accessibilityLabel={t('ask.mode')}
      accessibilityHint={t('ask.title')}
      onPress={() => router.push('/ask')}
      style={{
        minHeight: Math.max(MIN_TOUCH, 56),
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 14,
        borderRadius: 16,
        borderWidth: HAIRLINE,
        borderColor: colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <View
        accessible={false}
        importantForAccessibility="no"
        style={{ width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft }}
      >
        <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.accentText} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodySmall" weight="semibold">
          {t('ask.mode')}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {t('ask.title')}
        </Text>
      </View>
      <Text variant="caption" tone="muted">
        {t('ask.cost')}
      </Text>
      <Ionicons name={chevronForward} size={18} color={colors.textSecondary} accessible={false} importantForAccessibility="no" />
    </Pressable>
  );
}
