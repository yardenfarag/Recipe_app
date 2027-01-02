import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import type { AvoidFlag } from '@/components/AvoidFlagChip';
import { FilterChoice, FilterSheet, FilterTags, FilterToggle, ShowAs } from '@/components/FilterSheet';
import { FilterButton, HOME_GUTTER, HomeSearch, HubChips } from '@/components/HomeToolbar';
import { LibraryTabs } from '@/components/LibraryTabs';
import { RecipeCardsSkeleton } from '@/components/PageSkeletons';
import { RecipeCard } from '@/components/RecipeCard';
import { Screen } from '@/components/Screen';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { TopBar } from '@/components/ui/TopBar';
import { KitIcon, Radii } from '@/components/ui/tokens';
import { useCookingHub } from '@/hooks/useCookingHub';
import { useLibraryLayout } from '@/hooks/useLibraryLayout';
import { usePetTreatsAvailable } from '@/hooks/usePetTreats';
import { useSavedHubCards } from '@/hooks/useSavedHubCards';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce } from '@/lib/a11y';
import { toastSaveFailed } from '@/lib/failureText';
import { haptics } from '@/lib/haptics';
import { logTap } from '@/lib/interactionLog';
import { hubCardFlag, hubCardFlagLabel, hubCardFlagText } from '@shared/lib/hubAvoid';
import { HUB_PLATFORMS, platformLabelKey } from '@shared/lib/hubCards';
import { HUB_QUICK_FILTERS } from '@shared/lib/hubFilters';
import { HUB_SORT_OPTIONS } from '@shared/lib/supabase/cookingHub';
import { recipeCardToListRecipe } from '@shared/lib/recipeCardMap';

/** Space between the columns of the grid, and half of it around each card. */
const GRID_GAP = 12;

/**
 * Cooking Hub (PIN-226; the web's Hub page): recipes other people already snapped from public links, free to save
 * from the card itself. The same top as the Library: the switch, the search field with Filter, one row of chips. It is
 * sorted for the cook: their diets first, foods they don't like lower, their allergies last, and those cards carry a
 * flag (PIN-180).
 */
export default function CookingHubScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useThemePreference();
  // The Hub is for browsing photos: a grid on phones too, unless the Library's grid/list choice says otherwise.
  const { layout, numColumns, setLayout } = useLibraryLayout('grid');
  const {
    cards,
    loading,
    querying,
    refreshing,
    loadingMore,
    error,
    total,
    listEpoch,
    diets,
    avoidList,
    search,
    setSearch,
    selectedTags,
    toggleTag,
    quick,
    toggleQuick,
    pickChip,
    clearFilters,
    sort,
    setSort,
    platform,
    setPlatform,
    availableTags,
    refresh,
    pullRefresh,
    loadMore,
  } = useCookingHub();

  const rows = useMemo(
    () =>
      cards.map((card) => {
        const found = hubCardFlag(card, avoidList);
        const flag: AvoidFlag | undefined = found
          ? { kind: found.kind, text: hubCardFlagText(found, t), label: hubCardFlagLabel(found, t) }
          : undefined;
        return { card, recipe: recipeCardToListRecipe(card), flag };
      }),
    [cards, avoidList, t],
  );
  const saveOf = useSavedHubCards(
    cards,
    useCallback((err: unknown) => toastSaveFailed(err, t, t('home.saveFailed')), [t]),
  );
  const treats = usePetTreatsAvailable();
  const openSaved = useCallback((recipeId: string) => router.push(`/recipe/${recipeId}`), []);

  const listRef = useRef<FlatList<(typeof rows)[number]>>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterCount =
    quick.length + selectedTags.length + Number(platform !== 'all') + Number(sort !== 'popular');
  /** Filters that leave recipes out; the sort only moves them. */
  const narrowed = quick.length + selectedTags.length > 0 || platform !== 'all';
  const hasQuery = Boolean(search.trim());

  // The Library sends a search it found nothing for (?q=, PIN-197): look for it in the whole Hub.
  const { q } = useLocalSearchParams<{ q?: string }>();
  useEffect(() => {
    if (!q) return;
    clearFilters();
    setSearch(q);
    router.setParams({ q: undefined });
  }, [clearFilters, q, setSearch]);
  const showSearching = loading || querying;
  const grid = layout === 'grid';

  const showInlineError = Boolean(error) && cards.length > 0;
  useEffect(() => {
    if (showInlineError && !showSearching) announce(t('hub.loadFailedTitle'));
  }, [showInlineError, showSearching, t]);

  useEffect(() => {
    if (listEpoch === 0) return;
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [listEpoch]);

  const handleListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const remaining = contentSize.height - contentOffset.y - layoutMeasurement.height;
      if (remaining < 480) loadMore();
    },
    [loadMore],
  );

  const count = total || cards.length;

  // How the list is sorted for this cook, said in the Filter sheet.
  const order = useMemo(() => {
    const names = diets.map((diet) => t(`recipe.variants.${diet}.label`));
    let list = names.join(', ');
    try {
      list = new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(names);
    } catch {
      // Older engines have no Intl.ListFormat.
    }
    return [
      names.length > 0 ? t('web.hub.dietFirst', { diets: list }) : null,
      avoidList.allergies.length + avoidList.otherAllergies.length > 0 ? t('web.hub.avoidLastAllergies') : null,
      avoidList.dislikes.length > 0 ? t('web.hub.avoidLastDislikes') : null,
    ]
      .filter(Boolean)
      .join(' ');
  }, [avoidList, diets, i18n.language, t]);

  const header = (
    <View style={{ gap: 14, paddingBottom: 16 }}>
      {/* The same top as the Library's list, so the switch stays put when you use it. */}
      <TopBar credits={null} style={{ marginBottom: -6 }} />
      <LibraryTabs current="hub" recipeCount={null} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <HomeSearch value={search} onChange={setSearch} placeholder={t('hub.searchPlaceholder')} trackPrefix="hub" />
        <FilterButton count={filterCount} trackId="hub.filter.toggle" onPress={() => setFiltersOpen(true)} />
      </View>
      <HubChips
        sort={sort}
        quick={quick}
        narrowed={selectedTags.length > 0 || platform !== 'all'}
        onClearFilters={clearFilters}
        onPick={pickChip}
      >
        {treats ? (
          // Not a filter (PIN-243): the treats are in none of the Hub's lists, so it opens their own page.
          <Chip icon="paw-outline" trackId="hub.treats.open" onPress={() => router.push('/hub/treats')}>
            {t('petTreats.title')}
          </Chip>
        ) : null}
      </HubChips>

      {showInlineError ? (
        <Pressable
          trackId="hub.error_retry_inline"
          onPress={() => void refresh()}
          accessibilityRole="button"
          accessibilityHint={t('a11y.tapToRetryHint')}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            minHeight: 44,
            borderRadius: Radii.inner,
            paddingHorizontal: 14,
            paddingVertical: 10,
            backgroundColor: colors.dangerSoft,
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <KitIcon icon="refresh" size={16} color={colors.danger} />
          <Text variant="caption" weight="semibold" tone="danger" style={{ flex: 1 }}>
            {t('hub.loadFailedTitle')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <Screen tabScreen>
      <FlatList
        ref={listRef}
        key={`hub-${numColumns}`}
        data={rows}
        extraData={saveOf}
        keyExtractor={(item) => item.recipe.id}
        numColumns={numColumns}
        columnWrapperStyle={numColumns > 1 ? { marginBottom: GRID_GAP } : undefined}
        ListHeaderComponent={header}
        ListHeaderComponentStyle={numColumns > 1 ? { marginHorizontal: GRID_GAP / 2 } : undefined}
        renderItem={({ item, index }) => {
          const card = (
            <RecipeCard
              trackId="hub.recipe"
              recipe={item.recipe}
              index={index}
              variant={grid ? 'card' : 'row'}
              animateEnter={false}
              flag={item.flag}
              save={saveOf(item.card.id)}
              onOpenSaved={openSaved}
              onPress={() => router.push(`/hub/${item.recipe.id}`)}
            />
          );
          return grid ? (
            <View style={{ flex: 1, maxWidth: `${100 / numColumns}%`, paddingHorizontal: GRID_GAP / 2 }}>{card}</View>
          ) : (
            card
          );
        }}
        style={{ flex: 1 }}
        onScroll={handleListScroll}
        scrollEventThrottle={160}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              logTap('hub.pull_refresh');
              haptics.refresh();
              void pullRefresh();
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
          <View style={numColumns > 1 ? { marginHorizontal: GRID_GAP / 2 } : undefined}>
            {showSearching ? (
              <RecipeCardsSkeleton columns={numColumns} label={t('hub.searching')} />
            ) : error ? (
              <ErrorState
                trackId="hub.error"
                title={t('hub.loadFailedTitle')}
                body={t('list.loadFailedBody')}
                onRetry={() => void refresh()}
              />
            ) : narrowed ? (
              <EmptyState
                icon="options-outline"
                title={t('hub.noMatches')}
                body={t('states.hubFiltersBody')}
                action={
                  <Button trackId="hub.no_results.clear_filters" onPress={clearFilters}>
                    {t('library.clearFilters')}
                  </Button>
                }
                second={
                  hasQuery ? (
                    <Button variant="link" trackId="hub.no_results.clear_search" onPress={() => setSearch('')}>
                      {t('library.clearSearch')}
                    </Button>
                  ) : null
                }
              />
            ) : hasQuery ? (
              <EmptyState
                icon="search-outline"
                title={t('hub.noMatches')}
                body={t('hub.noMatchesHint')}
                action={
                  <Button trackId="hub.no_results.clear_search" onPress={() => setSearch('')}>
                    {t('library.clearSearch')}
                  </Button>
                }
                second={
                  <Button variant="link" trackId="hub.no_results.snap" onPress={() => router.push('/add')}>
                    {t('hub.snapFirst')}
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon="compass-outline"
                title={t('hub.emptyTitle')}
                body={t('hub.emptyBody')}
                action={
                  <Button trackId="hub.empty.snap_first" icon="add-circle-outline" onPress={() => router.push('/add')}>
                    {t('hub.snapFirst')}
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
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      />

      <FilterSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        onClear={clearFilters}
        canClear={filterCount > 0}
        count={count}
        trackPrefix="hub.filter"
      >
        <View>
          {HUB_QUICK_FILTERS.map((filter) => (
            <FilterToggle
              key={filter}
              label={t(`home.filter.${filter}`)}
              on={quick.includes(filter)}
              onToggle={() => toggleQuick(filter)}
              trackId={`hub.quick.${filter}`}
            />
          ))}
        </View>
        <FilterChoice
          label={t('web.library.sortBy')}
          value={sort}
          onChange={setSort}
          trackPrefix="hub.sort"
          note={order}
          options={HUB_SORT_OPTIONS.map((option) => ({ value: option.key, label: t(option.labelKey) }))}
        />
        <ShowAs layout={layout} onChange={setLayout} trackPrefix="hub.layout" />
        <FilterChoice
          label={t('web.hub.source')}
          value={platform}
          onChange={setPlatform}
          trackPrefix="hub.filter.source"
          options={HUB_PLATFORMS.map((value) => ({ value, label: t(platformLabelKey(value)) }))}
        />
        <FilterTags tags={availableTags} selected={selectedTags} onToggle={toggleTag} trackId="hub.filter.tag.toggle" />
      </FilterSheet>
    </Screen>
  );
}
