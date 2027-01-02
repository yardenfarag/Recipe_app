import type { ReactNode } from 'react';
import { View } from 'react-native';

import { CookieMark } from '@/components/CookieMark';
import { RecipeImage } from '@/components/RecipeImage';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { HAIRLINE } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';

/** The space at the sides of the events pages, as on the settings pages. */
export const EVENT_GUTTER = 20;

/** A tile of the event form with its title. */
export function FormTile({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <Tile padding={20} style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        <Text variant="h3">{title}</Text>
        {hint ? (
          <Text variant="caption" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      {children}
    </Tile>
  );
}

/** A dish's photo, or the cookie where there is none. */
export function DishPhoto({ uri, size, radius = 16 }: { uri?: string | null; size: number; radius?: number }) {
  const { colors } = useThemePreference();
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.backgroundElement,
      }}
    >
      {uri ? (
        <RecipeImage uri={uri} variant="thumb" size={size > 80 ? 'card' : 'row'} borderRadius={radius} style={{ width: size, height: size }} />
      ) : (
        <CookieMark size={Math.round(size / 3)} color={colors.primaryText} />
      )}
    </View>
  );
}

/** The bar that stays at the bottom of a page, for its one main action. */
export function BottomBar({ children }: { children: ReactNode }) {
  const { colors } = useThemePreference();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: EVENT_GUTTER,
        paddingVertical: 12,
        borderTopWidth: HAIRLINE,
        borderTopColor: colors.border,
        backgroundColor: colors.background,
      }}
    >
      {children}
    </View>
  );
}
