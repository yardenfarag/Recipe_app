import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { Tile, TileLabel } from '@/components/ui/Tile';
import { KitIcon } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import type { RemixTake } from '@shared/lib/supabase/transformRecipe';

/** A card shows the take's first swaps only; the full recipe has the rest. */
export const CARD_SWAPS = 4;

/**
 * One take of a remix in the list (PIN-204): its name, what changed, and up to four key swaps. Tapping it opens the
 * full take.
 */
export function RemixTakeCard({ take, onOpen }: { take: RemixTake; onOpen: () => void }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const swaps = take.key_swaps.slice(0, CARD_SWAPS);
  const swapLines = swaps.map((swap) => t('recipe.remixSwapFromTo', { new: swap.new, old: swap.old }));
  const label = [take.name, take.summary, ...swapLines].filter(Boolean).join('. ');

  return (
    <Tile
      size="md"
      padding={18}
      onPress={onOpen}
      trackId="recipe.remix.take_open"
      accessibilityLabel={label}
      accessibilityHint={t('recipe.remixSeeFull')}
      testID={`remix-take-${take.id}`}
      style={{ gap: 12 }}
    >
      <View style={{ gap: 4 }}>
        {take.name ? <Text variant="h3">{take.name}</Text> : null}
        <Text variant="bodySmall" tone="muted">
          {take.summary}
        </Text>
      </View>

      {swapLines.length > 0 ? (
        <View style={{ gap: 6 }}>
          <TileLabel>{t('recipe.remixKeySwaps')}</TileLabel>
          {swapLines.map((line, index) => (
            <View key={index} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
              <View style={{ paddingTop: 2 }}>
                <KitIcon icon="swap-horizontal" size={16} color={colors.primaryText} />
              </View>
              <Text variant="bodySmall" style={{ flex: 1, minWidth: 0 }}>
                {line}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Text variant="bodySmall" weight="semibold" tone="primary">
          {t('recipe.remixSeeFull')}
        </Text>
        <KitIcon icon="chevron-forward" size={16} color={colors.primaryText} />
      </View>
    </Tile>
  );
}
