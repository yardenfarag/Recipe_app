import { openBrowserAsync, WebBrowserPresentationStyle } from 'expo-web-browser';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { RecipeNotice } from '@/components/recipe/RecipeNotice';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { MIN_TOUCH } from '@/components/ui/tokens';
import type { AskSource } from '@shared/types/recipe';

/**
 * On an Ask Pinch recipe (PIN-65): Pinch wrote it, and from which sites. Each site opens in the in-app browser. With no
 * sources, it says to check the recipe, as a guessed one does; with them, to check the labels (PIN-246).
 */
export function AskedRecipeNote({ sources }: { sources: AskSource[] }) {
  const { t } = useTranslation();
  const body = sources.length > 0 ? t('recipe.askedFrom') : t('recipe.askedNoSources');
  return (
    <RecipeNotice tone="accent" icon="sparkles-outline" title={t('recipe.askedChip')}>
      <View testID="asked-note" style={{ gap: 4 }}>
        <Text variant="caption" tone="muted">
          {body}
        </Text>
        {sources.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 }}>
            {sources.map((source) => (
              <Pressable
                key={source.url}
                trackId="recipe.asked.source"
                accessibilityRole="link"
                accessibilityLabel={source.site}
                hitSlop={8}
                style={{ minHeight: MIN_TOUCH, justifyContent: 'center' }}
                onPress={() => void openBrowserAsync(source.url, { presentationStyle: WebBrowserPresentationStyle.AUTOMATIC })}
              >
                {/* A site name is a domain, which reads left to right in every language. */}
                <Text variant="bodySmall" weight="semibold" tone="primary" style={{ writingDirection: 'ltr' }}>
                  {source.site}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {/* Written by a model, maybe for an allergy typed in the ask that no banner knows of (PIN-246). */}
        {sources.length > 0 ? (
          <Text variant="caption" tone="muted">
            {t('avoid.checkLabels')}
          </Text>
        ) : null}
      </View>
    </RecipeNotice>
  );
}
