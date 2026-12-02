import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, useReducedMotion } from 'react-native-reanimated';

import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Text } from '@/components/ui/Text';
import { HAIRLINE, KitIcon, Radii } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce } from '@/lib/a11y';

/**
 * "Your remix is ready · See it" (PIN-204): a strip floating over the bottom of the recipe page when a remix the cook
 * closed the sheet on has finished. It never blocks the page; "See it" opens the sheet on the takes. Place it with
 * `bottom` (above the cook bar).
 */
export function RemixReadyBanner({
  bottom,
  onOpen,
  onDismiss,
}: {
  bottom: number;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    announce(t('recipe.remixReady'), { liveRegion: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', start: 0, end: 0, bottom, alignItems: 'center', paddingHorizontal: 16 }}
    >
      <Animated.View
        entering={reduceMotion ? FadeIn.duration(160) : FadeInDown.duration(260)}
        exiting={FadeOut.duration(160)}
        accessibilityLiveRegion="polite"
        style={{
          width: '100%',
          maxWidth: 520,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingStart: 16,
          paddingEnd: 4,
          paddingVertical: 4,
          borderRadius: Radii.card,
          borderWidth: HAIRLINE,
          borderColor: colors.border,
          backgroundColor: colors.primarySoft,
        }}
      >
        <KitIcon icon="sparkles" size={18} color={colors.primaryText} />
        <Text variant="bodySmall" weight="semibold" tone="primary" style={{ flex: 1, minWidth: 0 }}>
          {t('recipe.remixReady')}
        </Text>
        <Button variant="link" trackId="recipe.remix.ready_open" onPress={onOpen}>
          {t('recipe.remixReadyAction')}
        </Button>
        <IconButton
          icon="close"
          iconSize={18}
          color={colors.primaryText}
          label={t('common.close')}
          trackId="recipe.remix.ready_dismiss"
          onPress={onDismiss}
        />
      </Animated.View>
    </View>
  );
}
