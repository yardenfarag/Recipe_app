import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Text } from '@/components/ui/Text';
import { Radii } from '@/components/ui/tokens';
import type { CookPhoto } from '@/hooks/useCookPhoto';
import { useThemePreference } from '@/hooks/useThemePreference';
import { askConfirm } from '@/lib/dialog';

/**
 * "Your photo" on a recipe the cook has cooked (PIN-193): their picture of the dish with "Share" (PIN-219) and "Use as
 * cover", or the way to add one for whoever skipped it after cooking. `onPick` opens the camera or the library.
 */
export function YourPhoto({ photo, onPick }: { photo: CookPhoto; onPick: () => void }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();

  async function remove() {
    const sure = await askConfirm({
      title: t('recipe.cookPhoto.removeTitle'),
      message: t('recipe.cookPhoto.removeBody'),
      confirmLabel: t('recipeEditor.photo.remove'),
      destructive: true,
    });
    if (sure) photo.remove();
  }

  const saving = (
    <View accessibilityLiveRegion="polite" style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <ActivityIndicator size="small" color={colors.primaryText} />
      <Text variant="bodySmall" tone="muted">
        {t('recipe.cookPhoto.saving')}
      </Text>
    </View>
  );

  if (!photo.url) {
    if (photo.saving) return saving;
    return (
      <Button variant="secondary" size="sm" icon="camera-outline" trackId="recipe.cook_photo.add" onPress={onPick}>
        {t('recipe.cookPhoto.add')}
      </Button>
    );
  }

  return (
    <View
      testID="your-photo"
      style={{ gap: 10, padding: 10, borderRadius: Radii.inner, backgroundColor: colors.backgroundElement }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Image
          source={{ uri: photo.url }}
          contentFit="cover"
          transition={200}
          accessible
          accessibilityLabel={t('recipe.cookPhoto.yours')}
          accessibilityIgnoresInvertColors
          style={{ width: 96, height: 96, borderRadius: 12, backgroundColor: colors.border }}
        />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="h3">{t('recipe.cookPhoto.yours')}</Text>
          <Text variant="caption" tone="muted">
            {t('recipe.cookPhoto.onlyYou')}
          </Text>
          {photo.saving ? null : (
            <Button
              variant="outline"
              size="sm"
              icon="share-outline"
              trackId="recipe.cook_photo.share"
              onPress={photo.share}
              style={{ alignSelf: 'flex-start', marginTop: 6 }}
            >
              {t('recipe.share')}
            </Button>
          )}
        </View>
      </View>
      {photo.saving ? (
        saving
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Button
            variant="outline"
            size="sm"
            trackId={photo.isCover ? 'recipe.cook_photo.use_original' : 'recipe.cook_photo.use_as_cover'}
            onPress={photo.toggleCover}
            style={{ flexShrink: 1 }}
          >
            {photo.isCover ? t('recipe.cookPhoto.useOriginal') : t('recipe.cookPhoto.useAsCover')}
          </Button>
          <View style={{ flex: 1 }} />
          <IconButton
            icon="camera-outline"
            label={t('recipeEditor.photo.replace')}
            trackId="recipe.cook_photo.replace"
            onPress={onPick}
          />
          <IconButton
            icon="trash-outline"
            label={t('recipeEditor.photo.remove')}
            trackId="recipe.cook_photo.remove"
            onPress={() => void remove()}
          />
        </View>
      )}
    </View>
  );
}
