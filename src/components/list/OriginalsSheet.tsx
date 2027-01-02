import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { SheetModal } from '@/components/SheetModal';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { HAIRLINE } from '@/components/ui/tokens';
import { useAfterSheetDismiss } from '@/hooks/useAfterSheetDismiss';
import { useThemePreference } from '@/hooks/useThemePreference';
import type { CulinaryUnitLanguage } from '@shared/lib/culinaryUnits';
import type { ShoppingLine } from '@shared/lib/shopping/lines';
import { originalRow, originsText } from '@shared/lib/shopping/lineText';
import type { RecipeNames } from '@shared/lib/shopping/recipeNames';
import type { Household } from '@shared/types/household';

/**
 * What a line on the shopping list is made of: each name as the recipe wrote it, how much, and from where. "Keep
 * separate" takes the line apart, and the list remembers it (docs/adr/057-shopping-list-lines.md).
 */
export function OriginalsSheet({
  visible,
  line,
  names,
  household,
  language,
  onClose,
  onKeepSeparate,
}: {
  visible: boolean;
  /** Kept while the sheet slides away. */
  line: ShoppingLine | null;
  names: RecipeNames;
  household: Household | null;
  language: CulinaryUnitLanguage;
  onClose: () => void;
  onKeepSeparate: (line: ShoppingLine) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const gone = useAfterSheetDismiss();

  return (
    <SheetModal trackId="shopping_list.originals" visible={visible} onClose={onClose} onDismiss={gone.onDismiss} title={line?.name ?? ''}>
      {line ? (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 14 }}>
          <Text variant="caption" tone="muted" align="center">
            {originsText(line, t) ?? t('list.seeOriginal')}
          </Text>
          <Tile style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
            {line.items.map((item, index) => {
              const row = originalRow(item, { names, household, language }, t);
              return (
                <View
                  key={row.id}
                  accessible
                  accessibilityLabel={[row.name, row.amount, row.from].filter(Boolean).join(', ')}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: 12,
                    paddingVertical: 12,
                    borderTopWidth: index > 0 ? HAIRLINE : 0,
                    borderColor: colors.border,
                  }}
                >
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text variant="bodySmall" weight="semibold">
                      {row.name}
                    </Text>
                    <Text variant="caption" tone="muted">
                      {row.from}
                    </Text>
                  </View>
                  {row.amount ? (
                    <Text variant="caption" tone="muted" style={{ maxWidth: '40%', fontVariant: ['tabular-nums'] }}>
                      {row.amount}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </Tile>
          {line.items.length > 1 ? (
            <Button
              trackId="shopping_list.originals.keep_separate"
              variant="secondary"
              fullWidth
              onPress={() => {
                // The list changes once the sheet has gone (iOS stall, PIN-207).
                gone.run(() => onKeepSeparate(line));
                onClose();
              }}
            >
              {t('list.keepSeparate')}
            </Button>
          ) : null}
        </ScrollView>
      ) : null}
    </SheetModal>
  );
}
