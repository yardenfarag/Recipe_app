import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { DishPhoto } from '@/components/events/parts';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { KitIcon } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { courseName } from '@shared/lib/events/eventView';
import type { MenuView } from '@shared/lib/events/menu';

/** What guests will see at the link: the dishes, each one a way into its recipe when the recipes are included. */
export function MenuPreview({ name, date, view, full }: { name: string; date: string; view: MenuView; full: boolean }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  return (
    <Tile padding={20} style={{ gap: 18 }}>
      <View style={{ gap: 4 }}>
        <Text variant="h2">{name}</Text>
        <Text variant="bodySmall" tone="muted">
          {date}
        </Text>
      </View>
      {view.courses.map(({ course, dishes }) => (
        <View key={course} style={{ gap: 10 }}>
          <Text variant="caption" weight="semibold" tone="muted">
            {courseName(course, t)}
          </Text>
          {dishes.map((dish) => (
            <View key={dish.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <DishPhoto uri={dish.candidate?.imageUrl} size={48} radius={12} />
              <Text variant="bodySmall" weight="semibold" style={{ flex: 1 }}>
                {dish.title}
              </Text>
              {full && dish.candidate ? <KitIcon icon="chevron-forward" size={18} color={colors.textSecondary} /> : null}
            </View>
          ))}
        </View>
      ))}
    </Tile>
  );
}
