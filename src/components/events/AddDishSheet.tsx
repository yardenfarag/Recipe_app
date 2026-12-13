import { router } from 'expo-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, View } from 'react-native';

import { DishPhoto } from '@/components/events/parts';
import { SheetModal } from '@/components/SheetModal';
import { FieldInput } from '@/components/text-input';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { KitIcon } from '@/components/ui/tokens';
import { useAfterSheetDismiss } from '@/hooks/useAfterSheetDismiss';
import { useThemePreference } from '@/hooks/useThemePreference';
import { courseName } from '@shared/lib/events/eventView';
import { recipeDisplayTitle } from '@shared/lib/recipeDisplayTitle';
import { filterAndSortRecipes } from '@shared/lib/recipeListQuery';
import { EVENT_COURSES } from '@shared/types/event';
import type { Recipe, RecipeCourse } from '@shared/types/recipe';

type AddDishSheetProps = {
  visible: boolean;
  onClose: () => void;
  recipes: Recipe[];
  language: string;
  onAdd: (course: RecipeCourse, recipe: Recipe) => void;
};

/** Put one of the host's own recipes on the menu: pick the course, then tap a recipe. */
export function AddDishSheet({ visible, onClose, recipes, language, onAdd }: AddDishSheetProps) {
  const { t } = useTranslation();
  // The menu changes once the sheet has gone (iOS stall, PIN-207).
  const sheetGone = useAfterSheetDismiss();
  return (
    <SheetModal visible={visible} onClose={onClose} onDismiss={sheetGone.onDismiss} title={t('events.menu.addOwn')} trackId="events.add_recipe">
      {visible ? (
        <Body
          recipes={recipes}
          language={language}
          onAdd={(course, recipe) => {
            sheetGone.run(() => onAdd(course, recipe));
            onClose();
          }}
          onSnap={() => {
            sheetGone.run(() => router.push('/add'));
            onClose();
          }}
        />
      ) : null}
    </SheetModal>
  );
}

function Body({ recipes, language, onAdd, onSnap }: Pick<AddDishSheetProps, 'recipes' | 'language' | 'onAdd'> & { onSnap: () => void }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const [course, setCourse] = useState<RecipeCourse>('main');
  const [search, setSearch] = useState('');
  const query = useDeferredValue(search);
  // Recipes labelled with the course come first; the others can still be served as it.
  const shown = useMemo(() => {
    const found = filterAndSortRecipes(recipes, { searchQuery: query, sort: 'title_asc' });
    const fits = (recipe: Recipe) => recipe.courses?.includes(course) ?? false;
    return [...found.filter(fits), ...found.filter((recipe) => !fits(recipe))];
  }, [course, query, recipes]);

  return (
    <View style={{ flex: 1, gap: 14, paddingHorizontal: 20, paddingTop: 8 }}>
      <View style={{ gap: 8 }}>
        <Text variant="bodySmall" weight="semibold">
          {t('events.menu.addCourse')}
        </Text>
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {EVENT_COURSES.map((one) => (
            <Chip key={one} kind="radio" size="sm" selected={course === one} trackId={`events.add_recipe.course.${one}`} onPress={() => setCourse(one)}>
              {courseName(one, t)}
            </Chip>
          ))}
        </View>
      </View>
      <FieldInput
        placeholder={t('events.menu.addSearch')}
        accessibilityLabel={t('events.menu.addSearch')}
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
        leading={<KitIcon icon="search-outline" size={18} color={colors.textSecondary} />}
      />
      <FlatList
        data={shown}
        keyExtractor={(recipe) => recipe.id}
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1, marginHorizontal: -8 }}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListEmptyComponent={
          <View style={{ alignItems: 'center', gap: 16, paddingVertical: 32, paddingHorizontal: 16 }}>
            <Text variant="bodySmall" tone="muted" align="center">
              {recipes.length === 0 ? t('list.noRecipesYet') : t('events.menu.addNone')}
            </Text>
            {recipes.length === 0 ? (
              <Button trackId="events.add_recipe.snap" icon="add" onPress={onSnap} style={{ alignSelf: 'center' }}>
                {t('library.snapFirst')}
              </Button>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            trackId="events.add_recipe.pick"
            accessibilityRole="button"
            onPress={() => onAdd(course, item)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              minHeight: 60,
              padding: 8,
              borderRadius: 16,
              backgroundColor: pressed ? colors.backgroundElement : 'transparent',
            })}
          >
            <DishPhoto uri={item.image_url} size={48} radius={12} />
            <Text variant="bodySmall" weight="semibold" numberOfLines={2} style={{ flex: 1 }}>
              {recipeDisplayTitle(item, language)}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}
