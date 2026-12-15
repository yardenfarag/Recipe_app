import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { KitIcon, MIN_TOUCH } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { formatCookedDate } from '@shared/lib/formatCookedDate';

/**
 * The cook's own history with a recipe, near its title: their photo, how many times they cooked it, when, and the note
 * they left themselves. A tap edits the note. Nothing before the first cook.
 */
export function CookHistory({
  count,
  lastCookedAt,
  note,
  noteInRecipe = false,
  photoUrl,
  language,
  onEditNote,
}: {
  count: number;
  lastCookedAt?: string;
  note: string;
  /** The recipe was updated from this note: it says so, or the cook would do it twice (PIN-237). */
  noteInRecipe?: boolean;
  photoUrl?: string | null;
  language: string;
  onEditNote: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const date = lastCookedAt ? formatCookedDate(lastCookedAt, language) : '';
  if (!date || count < 1) return null;
  const times = t('recipe.cookedTimes', { count });
  const last = t('recipe.cookedOn', { date });
  const own = note.trim();
  const done = own !== '' && noteInRecipe ? t('madeYours.noteInRecipe') : '';

  return (
    <Pressable
      trackId="recipe.history.note"
      testID="cook-history"
      onPress={onEditNote}
      accessibilityRole="button"
      accessibilityLabel={[times, last, own, done].filter(Boolean).join('. ')}
      accessibilityHint={t('recipe.cookedNoteTitle')}
      style={({ pressed }) => ({ minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.7 : 1 })}
    >
      {photoUrl ? (
        <Image
          source={{ uri: photoUrl }}
          contentFit="cover"
          accessible={false}
          accessibilityIgnoresInvertColors
          style={{ width: 52, height: 52, borderRadius: 12, backgroundColor: colors.border }}
        />
      ) : (
        <KitIcon icon="restaurant-outline" size={18} color={colors.textSecondary} />
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text variant="bodySmall">
          <Text variant="bodySmall" weight="semibold">
            {times}
          </Text>
          <Text variant="bodySmall" tone="muted">{` · ${last}`}</Text>
        </Text>
        {own ? <Text variant="bodySmall" tone={done ? 'muted' : 'primary'}>{`“${own}”`}</Text> : null}
        {done ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <KitIcon icon="checkmark" size={16} color={colors.primaryText} />
            <Text variant="bodySmall" weight="semibold" tone="primary" style={{ flexShrink: 1 }}>
              {done}
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}
