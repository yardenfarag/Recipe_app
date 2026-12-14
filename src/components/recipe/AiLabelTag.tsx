import { useTranslation } from 'react-i18next';

import { Pressable } from '@/components/ui/Pressable';
import { TileBadge } from '@/components/ui/Tile';
import { KitIcon } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { showNotice } from '@/lib/dialog';

/**
 * "Made with AI", next to the "Saved from" tag, when the platform labels the original post so (PIN-227, ADR 041).
 * Tapping it says who labelled it and what that means. Not the "AI image" mark, which is about a picture Pinch drew.
 */
export function AiLabelTag({ platform }: { platform: string }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const title = t('recipe.aiLabelTitle', { platform });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t('recipe.aiLabelTag')}. ${title}`}
      trackId="recipe.ai_label"
      hitSlop={10}
      onPress={() => void showNotice({ title, message: t('recipe.aiLabelBody') })}
      style={({ pressed }) => ({
        alignSelf: 'flex-start',
        maxWidth: '100%',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <TileBadge iconEnd={<KitIcon icon="information-circle-outline" size={14} color={colors.primaryText} />}>
        {t('recipe.aiLabelTag')}
      </TileBadge>
    </Pressable>
  );
}
