import { useMemo, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { resolveRecipeSourceLanguage } from '@shared/lib/recipeSourceLanguage';
import { translateStatusLines } from '@shared/lib/snapProgress';

import { Screen } from '@/components/Screen';
import { TimedWait } from '@/components/TimedWait';
import { KitIcon, Radii } from '@/components/ui/tokens';
import { Text } from '@/components/ui/Text';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useThemePreference } from '@/hooks/useThemePreference';

/** A translation that is already saved is on screen sooner than this, and then the wait never shows. */
const SHOW_AFTER_MS = 350;

/**
 * Shown while a recipe written in another language than the app's is translated for the first time, so the reader
 * doesn't see it in its own language and then watch it change (ADR 012): the Snap wait, with the two languages under
 * it (the web's TranslatingWait). `back` is the screen's own way back, as on its other states before the recipe.
 */
export function RecipeTranslatingScreen({
  back,
  recipe,
}: {
  back: ReactNode;
  recipe: Parameters<typeof resolveRecipeSourceLanguage>[0];
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { language } = useLanguagePreference();
  const lines = useMemo(() => translateStatusLines(), []);
  const source = t(`languages.${resolveRecipeSourceLanguage(recipe)}`, { defaultValue: '' });
  const target = t(`languages.${language}`, { defaultValue: '' });
  return (
    <Screen edges={['top', 'bottom']}>
      {back}
      <Animated.View
        entering={FadeIn.delay(SHOW_AFTER_MS).duration(200)}
        style={{ flex: 1, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 20 }}
      >
        <TimedWait kind="translate" lines={lines} style={{ flex: 1 }}>
          {source && target ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                maxWidth: '100%',
                borderRadius: Radii.inner,
                backgroundColor: colors.backgroundElement,
                paddingHorizontal: 16,
                paddingVertical: 10,
              }}
            >
              <Text variant="bodySmall" weight="medium" tone="muted">
                {source}
              </Text>
              <KitIcon icon="arrow-forward" size={16} color={colors.textSecondary} directional />
              <Text variant="bodySmall" weight="medium">
                {target}
              </Text>
            </View>
          ) : null}
        </TimedWait>
      </Animated.View>
    </Screen>
  );
}
