import { useTranslation } from 'react-i18next';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Text } from '@/components/ui/Text';
import { KitIcon, Radii } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { useOffline } from '@/lib/network';

/** A small "Offline" chip on the Library and the recipe page while the phone can't reach Pinch (PIN-198). */
export function OfflineNote({ style }: { style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const offline = useOffline();
  if (!offline) return null;
  return (
    <View
      accessible
      accessibilityLabel={t('states.offlineHint')}
      accessibilityLiveRegion="polite"
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'flex-start',
          gap: 6,
          borderRadius: Radii.pill,
          paddingHorizontal: 12,
          paddingVertical: 6,
          backgroundColor: colors.backgroundElement,
        },
        style,
      ]}
    >
      <KitIcon icon="cloud-offline-outline" size={14} color={colors.textSecondary} />
      <Text variant="caption" weight="semibold" tone="muted">
        {t('states.offline')}
      </Text>
    </View>
  );
}
