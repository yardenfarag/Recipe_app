import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { sharedSwapText, sharedVersionTitle, type SharedVersion } from '@shared/lib/shareVersion';

/**
 * Whose version a shared recipe is and what they changed, never why (PIN-238, ADR 042). The friend reads it on the
 * shared recipe, and the cook sees the same thing before sharing.
 */
export function SharedVersionNote({ version }: { version: SharedVersion }) {
  const { t } = useTranslation();
  return (
    <Tile size="md" padding={18} style={{ gap: 6 }}>
      <Text variant="h3">{sharedVersionTitle(version, t)}</Text>
      <Text variant="bodySmall" tone="muted">
        {t(version.swaps.length > 0 ? 'recipe.shareVersion.changed' : 'recipe.shareVersion.unlisted')}
      </Text>
      {version.swaps.map((swap) => (
        <View key={`${swap.from}>${swap.to ?? ''}`} style={{ flexDirection: 'row', gap: 8 }}>
          <Text variant="bodySmall" tone="muted" accessible={false} importantForAccessibility="no">
            •
          </Text>
          <Text variant="bodySmall" style={{ flex: 1, minWidth: 0 }}>
            {sharedSwapText(swap, t)}
          </Text>
        </View>
      ))}
    </Tile>
  );
}
