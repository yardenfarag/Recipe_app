import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';

import { HOME_GUTTER } from '@/components/HomeToolbar';
import { RecipeCardsSkeleton } from '@/components/PageSkeletons';
import { RecipeCard } from '@/components/RecipeCard';
import { Screen } from '@/components/Screen';
import { Button } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { useLibraryLayout } from '@/hooks/useLibraryLayout';
import { usePetTreats } from '@/hooks/usePetTreats';
import { useSavedHubCards } from '@/hooks/useSavedHubCards';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce } from '@/lib/a11y';
import { toastSaveFailed } from '@/lib/failureText';
import { haptics } from '@/lib/haptics';
import { logTap } from '@/lib/interactionLog';
import type { PetKey } from '@shared/lib/petFoods';
import { recipeCardToListRecipe } from '@shared/lib/recipeCardMap';
import type { RecipeCard as HubCard } from '@shared/types/recipeCard';

/** Space between the columns of the grid, as in the Hub. */
const GRID_GAP = 12;
const NO_CARDS: HubCard[] = [];

type Choice = 'all' | PetKey;

/**
 * Homemade treats for dogs and cats (PIN-243), opened from the Hub. They are in none of the Hub's own lists, and the
 * cards carry no diet or allergy fit: that is about what the cook eats. The stack header has the name and the way back.
 */
export default function PetTreatsScreen() {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { layout, numColumns } = useLibraryLayout('grid');
  const [choice, setChoice] = useState<Choice>('all');
  const { cards, failed, refreshing, refresh, retry, loadingMore, loadMore } = usePetTreats(choice === 'all' ? null : choice);
  const shown = cards ?? NO_CARDS;
  const rows = useMemo(() => shown.map((card) => ({ ...recipeCardToListRecipe(card), treat_for: card.treat_for })), [shown]);
  const saveOf = useSavedHubCards(
    shown,
    useCallback((err: unknown) => toastSaveFailed(err, t, t('home.saveFailed')), [t]),
  );
  const openSaved = useCallback((recipeId: string) => router.push(`/recipe/${recipeId}`), []);
  const grid = layout === 'grid';
  const inset = numColumns > 1 ? { marginHorizontal: GRID_GAP / 2 } : undefined;

  const failedOverCards = failed && rows.length > 0;
  useEffect(() => {
    if (failedOverCards) announce(t('petTreats.loadFailed'));
  }, [failedOverCards, t]);

  return (
    <Screen edges={['bottom']}>
      <FlatList
        key={`treats-${numColumns}`}
        data={rows}
        extraData={saveOf}
        keyExtractor={(recipe) => recipe.id}
        numColumns={numColumns}
        columnWrapperStyle={numColumns > 1 ? { marginBottom: GRID_GAP } : undefined}
        ListHeaderComponent={
          <View style={{ gap: 14, paddingTop: 8, paddingBottom: 16 }}>
            <Text tone="muted">{t('petTreats.subtitle')}</Text>
            <SegmentedControl<Choice>
              fullWidth
              label={t('petTreats.title')}
              value={choice}
              onChange={setChoice}
              options={[
                { value: 'all', label: t('petTreats.all'), trackId: 'hub.treats.all' },
                { value: 'dog', label: t('petTreats.dogs'), trackId: 'hub.treats.dog' },
                { value: 'cat', label: t('petTreats.cats'), trackId: 'hub.treats.cat' },
              ]}
            />
            {failedOverCards ? (
              <Button variant="outline" size="sm" icon="refresh" trackId="hub.treats.error_retry_inline" onPress={retry}>
                {`${t('petTreats.loadFailed')} · ${t('common.tryAgain')}`}
              </Button>
            ) : null}
          </View>
        }
        ListHeaderComponentStyle={inset}
        renderItem={({ item, index }) => {
          const card = (
            <RecipeCard
              trackId="hub.treats.recipe"
              recipe={item}
              index={index}
              variant={grid ? 'card' : 'row'}
              animateEnter={false}
              save={saveOf(item.id)}
              onOpenSaved={openSaved}
              onPress={() => router.push(`/hub/${item.id}`)}
            />
          );
          return grid ? (
            <View style={{ flex: 1, maxWidth: `${100 / numColumns}%`, paddingHorizontal: GRID_GAP / 2 }}>{card}</View>
          ) : (
            card
          );
        }}
        style={{ flex: 1 }}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              logTap('hub.treats.pull_refresh');
              haptics.refresh();
              void refresh();
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator
              style={{ paddingVertical: 16 }}
              color={colors.primary}
              accessibilityLabel={t('a11y.loadingMoreRecipes')}
            />
          ) : null
        }
        ListEmptyComponent={
          <View style={inset}>
            {failed ? (
              <ErrorState trackId="hub.treats.error" title={t('petTreats.loadFailed')} body={t('list.loadFailedBody')} onRetry={retry} />
            ) : cards === null ? (
              <RecipeCardsSkeleton columns={numColumns} />
            ) : choice === 'all' ? (
              // Opened by a link before there are any: the other treats are no way out of here.
              <EmptyState
                icon="paw-outline"
                title={t('petTreats.emptyTitle')}
                action={
                  <Button trackId="hub.treats.back_to_hub" onPress={() => router.dismissTo('/hub')}>
                    {t('hub.backToHub')}
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon="paw-outline"
                title={t('petTreats.emptyTitle')}
                body={t('petTreats.emptyBody')}
                action={
                  <Button trackId="hub.treats.show_all" onPress={() => setChoice('all')}>
                    {t('petTreats.showAll')}
                  </Button>
                }
              />
            )}
          </View>
        }
        contentContainerStyle={{
          paddingHorizontal: numColumns > 1 ? HOME_GUTTER - GRID_GAP / 2 : HOME_GUTTER,
          paddingBottom: 28,
          gap: numColumns > 1 ? 0 : 10,
          flexGrow: 1,
        }}
        showsVerticalScrollIndicator={false}
      />
    </Screen>
  );
}
