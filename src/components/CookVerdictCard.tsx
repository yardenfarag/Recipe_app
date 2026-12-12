import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { RecipeImage } from '@/components/RecipeImage';
import { IconButton } from '@/components/ui/IconButton';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { recipeCover } from '@shared/lib/recipeCover';
import type { CookToAskAbout, CookVerdict } from '@shared/lib/supabase/cookPhotos';
import type { Recipe } from '@shared/types/recipe';

type CookVerdictCardProps = {
  cook: CookToAskAbout;
  /** The Library's recipes: a loaded one has the title in the reader's language, and the latest photo. */
  recipes: Recipe[];
  onAnswer: (verdict: CookVerdict) => void;
};

/**
 * "How did it turn out?" (PIN-193): a small card at the top of the Library, the next time the cook opens the app
 * within three days of cooking. One tap answers it, or closes it, and it's gone (useCookVerdict).
 */
export function CookVerdictCard({ cook, recipes, onAnswer }: CookVerdictCardProps) {
  const { t } = useTranslation();
  const loaded = recipes.find((recipe) => recipe.id === cook.recipe.id);
  const cover = recipeCover(loaded ?? cook.recipe, { preferOwn: true });

  return (
    <Tile padding={12} testID="cook-verdict" style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {cover.url ? (
          <RecipeImage
            uri={cover.url}
            whole={cover.own}
            aiGenerated={cover.generated}
            borderRadius={14}
            style={{ width: 56, height: 56 }}
          />
        ) : null}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="h3" accessibilityRole="header">
            {t('recipe.cookVerdict.title')}
          </Text>
          <Text variant="bodySmall" tone="muted" numberOfLines={1}>
            {loaded?.display_title ?? cook.recipe.title}
          </Text>
        </View>
        <IconButton
          icon="close"
          iconSize={20}
          label={t('common.dismiss')}
          trackId="library.cook_verdict.dismiss"
          onPress={() => onAnswer('skipped')}
          style={{ alignSelf: 'flex-start' }}
        />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <IconButton
          variant="tile"
          icon="thumbs-up-outline"
          label={t('recipe.cookVerdict.up')}
          trackId="library.cook_verdict.up"
          onPress={() => onAnswer('up')}
          style={{ flex: 1 }}
        />
        <IconButton
          variant="tile"
          icon="thumbs-down-outline"
          label={t('recipe.cookVerdict.down')}
          trackId="library.cook_verdict.down"
          onPress={() => onAnswer('down')}
          style={{ flex: 1 }}
        />
      </View>
    </Tile>
  );
}
