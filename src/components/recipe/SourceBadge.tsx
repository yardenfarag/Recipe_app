import { useTranslation } from 'react-i18next';

import { Pressable } from '@/components/ui/Pressable';
import { TileBadge } from '@/components/ui/Tile';
import { KitIcon } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { openOriginal } from '@/lib/openOriginal';
import type { RecipeSource } from '@shared/lib/recipeSource';
import { showToast } from '@shared/lib/toast';

/** The "Saved from TikTok · @lazy.chef" tag as a link: tapping it opens the original. */
export function SourceBadge({ label, url, platform }: { label: string; url: string; platform: RecipeSource['platform'] }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${label}. ${t('web.recipe.viewOriginal')}`}
      trackId="recipe.view_original"
      // The tag is 26 high: this makes the tap area 46 without moving anything.
      hitSlop={10}
      onPress={() => {
        openOriginal(url, platform).catch(() => showToast(t('snap.genericError'), 'error'));
      }}
      style={({ pressed }) => ({
        alignSelf: 'flex-start',
        maxWidth: '100%',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <TileBadge iconEnd={<KitIcon icon="open-outline" size={13} color={colors.primaryText} directional />}>{label}</TileBadge>
    </Pressable>
  );
}
