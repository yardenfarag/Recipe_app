import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type AlertButton,
  Platform,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { AddToCollectionModal } from '@/components/AddToCollectionModal';
import { AddRecipesToCollectionModal } from '@/components/AddRecipesToCollectionModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CookieMark } from '@/components/CookieMark';
import { CookMonthCard } from '@/components/CookMonthCard';
import { CookVerdictCard } from '@/components/CookVerdictCard';
import { EventsCard } from '@/components/events/EventsCard';
import { FilterChoice, FilterSheet, FilterTags, FilterToggle, ShowAs } from '@/components/FilterSheet';
import { FilterButton, HOME_GUTTER as GUTTER, HomeSearch, LibraryChips } from '@/components/HomeToolbar';
import { NameEditModal } from '@/components/NameEditModal';
import { OfflineNote } from '@/components/OfflineNote';
import { LibrarySkeleton, RecipeCardsSkeleton } from '@/components/PageSkeletons';
import { RecipeActionsMenu } from '@/components/RecipeActionsMenu';
import { RecipeCard } from '@/components/RecipeCard';
import { Screen } from '@/components/Screen';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { TopBar } from '@/components/ui/TopBar';
import { LibraryTabs } from '@/components/LibraryTabs';
import { KitIcon, Radii, type IconName } from '@/components/ui/tokens';
import { useAuth } from '@/hooks/useAuth';
import { useCollections } from '@/hooks/useCollections';
import { shareCollectionLink } from '@/lib/shareCollectionLink';
import { useCookMonth } from '@/hooks/useCookMonth';
import { useCookVerdict } from '@/hooks/useCookVerdict';
import { useLibraryLayout } from '@/hooks/useLibraryLayout';
import { useHomeNames } from '@/hooks/useHomeNames';
import { useMeaningSearch } from '@/hooks/useMeaningSearch';
import { useRecipes } from '@/hooks/useRecipes';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce } from '@/lib/a11y';
import { toastSaveFailed } from '@/lib/failureText';
import { useOffline } from '@/lib/network';
import { openRecipeEditor } from '@/lib/openRecipeEditor';
import { recipeChangesFor } from '@/lib/recipeChanges';
import { logLibraryFirstShown } from '@/lib/startTiming';
import { isOwnVersion } from '@shared/lib/ownVersion';
import { mostlyAtHome } from '@shared/lib/pantry';
import { isPetTreat } from '@shared/lib/petTreats';
import {
  applyQuickFilters,
  filterAndSortRecipes,
  isRecipeLibraryFiltered,
  RECIPE_QUICK_FILTERS,
  RECIPE_SORT_OPTIONS,
  RecipeSortKey,
  toggleQuickFilter,
  type RecipeQuickFilter,
} from '@shared/lib/recipeListQuery';
import { collectLibraryTags } from '@shared/lib/recipeTags';
import { translateAppError } from '@shared/lib/translateAppError';
import {
  isCollectionNameTaken,
  isRecipeNameTaken,
  recipeVisibleName,
} from '@shared/lib/uniqueNames';
import { Recipe } from '@shared/types/recipe';

type CollectionNameModalState =
  | { mode: 'create' }
  | { mode: 'rename'; id: string; name: string }
  | null;

/** One line of the list: a recipe row, or a row of photo cards in the grid. */
type LibraryLine = { key: string; recipes: Recipe[] };

/**
 * The home page (PIN-226; the web's LibraryScreen): your recipes, and little else. The logo, the My Library / Hub
 * switch, a search field that also takes a link, one row of chips (All, Favorites, the collections), then the recipes
 * as photo cards. Everything else that narrows or sorts them is behind Filter.
 */
export default function HomeScreen() {
  const { t, i18n } = useTranslation();
  const {
    recipes,
    loading,
    loadingMore,
    total,
    fromSavedCopy,
    error,
    refresh,
    loadMore,
    ensureAllLoaded,
  } = useRecipes({ paged: true });
  const offline = useOffline();
  const hasRecipes = !loading && recipes.length > 0;
  useEffect(() => {
    if (hasRecipes) logLibraryFirstShown(fromSavedCopy ? 'saved' : 'network');
    // Only the first time recipes show.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasRecipes]);
  const {
    collections,
    createCollection,
    renameCollection,
    deleteCollection,
    setMembershipsForRecipe,
    addRecipesToCollection,
    collectionsForRecipe,
  } = useCollections();
  const { colors } = useThemePreference();
  const { user } = useAuth();
  const { layout, numColumns, setLayout } = useLibraryLayout('grid');
  const params = useLocalSearchParams<{
    tag?: string;
    /** The recipe whose tag was tapped, for "Back to recipe". */
    from?: string;
    fromTitle?: string;
    collection?: string;
    favorites?: string;
    saved?: string;
  }>();

  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<RecipeSortKey>('newest');
  const [quick, setQuick] = useState<RecipeQuickFilter[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [fillCollectionId, setFillCollectionId] = useState<string | null>(null);
  const [nameModal, setNameModal] = useState<CollectionNameModalState>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [menuRecipe, setMenuRecipe] = useState<Recipe | null>(null);
  const [collectionRecipe, setCollectionRecipe] = useState<Recipe | null>(null);
  const [renameTarget, setRenameTarget] = useState<Recipe | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Recipe | null>(null);
  const [deleteCollectionId, setDeleteCollectionId] = useState<string | null>(null);
  const deferredSearch = useDeferredValue(search);

  useEffect(() => {
    const tagParam = typeof params.tag === 'string' ? params.tag.trim().toLowerCase() : '';
    if (tagParam) {
      setSelectedTags((prev) => (prev.includes(tagParam) ? prev : [...prev, tagParam]));
    }
  }, [params.tag]);

  // A tag tapped on a recipe opens the Library filtered by it, which closes the recipe. Offer the way back while
  // that tag is still selected.
  const fromTag = typeof params.tag === 'string' ? params.tag.trim().toLowerCase() : '';
  const backToRecipeId =
    typeof params.from === 'string' && params.from && fromTag && selectedTags.includes(fromTag) ? params.from : null;
  const goBackToRecipe = useCallback(() => {
    if (!backToRecipeId) return;
    router.setParams({ from: undefined, fromTitle: undefined });
    router.push({ pathname: '/recipe/[id]', params: { id: backToRecipeId } });
  }, [backToRecipeId]);

  useEffect(() => {
    const collectionParam =
      typeof params.collection === 'string' ? params.collection.trim() : '';
    if (collectionParam) {
      setSelectedCollectionId(collectionParam);
    }
  }, [params.collection]);

  useEffect(() => {
    if (params.favorites === '1' || params.favorites === 'true') {
      setFavoritesOnly(true);
    }
  }, [params.favorites]);

  useEffect(() => {
    if (params.saved === '1' || params.saved === 'true') {
      setSavedBanner(true);
      announce(t('library.saved'));
      router.setParams({ saved: undefined });
    }
  }, [params.saved, t]);

  // Offline has its own note.
  const showRefreshFailed = Boolean(error) && recipes.length > 0 && !offline;
  useEffect(() => {
    if (showRefreshFailed) announce(t('library.refreshFailed'));
  }, [showRefreshFailed, t]);

  const availableTags = useMemo(() => collectLibraryTags(recipes), [recipes]);

  const collectionAllowlist = useMemo(() => {
    if (!selectedCollectionId) return null;
    const collection = collections.find((c) => c.id === selectedCollectionId);
    return new Set(collection?.recipeIds ?? []);
  }, [collections, selectedCollectionId]);

  // "I have most of it at home" needs the pantry, which is read only once it is wanted.
  const atHomeOn = quick.includes('atHome');
  const home = useHomeNames(atHomeOn || filtersOpen);
  const isMostlyAtHome = useMemo(
    () => {
      if (!home.names) return null;
      const atHome = mostlyAtHome(home.names);
      // "What can I cook now" is about dinner, so a treat for a pet (PIN-243) is never the answer.
      return (recipe: Recipe) => atHome !== null && !isPetTreat(recipe) && atHome(recipe);
    },
    [home.names],
  );

  // Longer searches are also looked up by meaning; the words' answers show at once and don't wait for it (PIN-118).
  const meaning = useMeaningSearch(recipes, deferredSearch);

  const displayedRecipes = useMemo(() => {
    const filtered = applyQuickFilters(
      filterAndSortRecipes(recipes, {
        searchQuery: deferredSearch,
        meaning: meaning.hits,
        sort,
        selectedTags,
        recipeIdAllowlist: collectionAllowlist,
      }),
      quick,
      isMostlyAtHome,
    );
    if (!favoritesOnly) return filtered;
    return filtered.filter((r) => r.is_favorite === true);
  }, [recipes, deferredSearch, meaning.hits, sort, selectedTags, collectionAllowlist, favoritesOnly, quick, isMostlyAtHome]);

  const hasActiveFilters =
    isRecipeLibraryFiltered(deferredSearch, sort, selectedTags, selectedCollectionId) ||
    favoritesOnly ||
    quick.length > 0;

  // "How did it turn out?" about something cooked in the past few days (PIN-193).
  const verdict = useCookVerdict(user?.id ?? null);
  const cookMonth = useCookMonth(user?.id ?? null, recipes, i18n.language);
  useEffect(() => {
    if (hasActiveFilters) void ensureAllLoaded();
  }, [ensureAllLoaded, hasActiveFilters]);

  const handleListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
      const remaining = contentSize.height - contentOffset.y - layoutMeasurement.height;
      if (remaining < 480) loadMore();
    },
    [loadMore],
  );

  const clearFilters = useCallback(() => {
    setSearch('');
    setSort('newest');
    setSelectedTags([]);
    setSelectedCollectionId(null);
    setFavoritesOnly(false);
    setQuick([]);
  }, []);

  /** Filter's own Clear: the search and the chosen chip stay. */
  const clearSheet = useCallback(() => {
    setSort('newest');
    setSelectedTags([]);
    setQuick([]);
  }, []);
  const sheetCount = quick.length + selectedTags.length + Number(sort !== 'newest');

  const handleToggleTag = useCallback((tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  }, []);

  const handleToggleQuick = useCallback((filter: RecipeQuickFilter) => {
    setQuick((prev) => toggleQuickFilter(prev, filter));
  }, []);

  // All, Favorites and the collections: exactly one is on.
  const handleShowAll = useCallback(() => {
    setFavoritesOnly(false);
    setSelectedCollectionId(null);
  }, []);
  const handleShowFavorites = useCallback(() => {
    setFavoritesOnly(true);
    setSelectedCollectionId(null);
  }, []);
  const handleSelectCollection = useCallback((id: string) => {
    setFavoritesOnly(false);
    setSelectedCollectionId(id);
  }, []);

  const openCreateCollection = useCallback(() => {
    setNameDraft('');
    setNameModal({ mode: 'create' });
  }, []);

  const openRecipeMenu = useCallback((recipe: Recipe) => {
    setMenuRecipe(recipe);
  }, []);

  const handleManageCollection = useCallback(
    (id: string) => {
      const collection = collections.find((c) => c.id === id);
      if (!collection) return;

      // Android shows three buttons at most: there, a tap outside or Back is the way to cancel.
      const buttons: AlertButton[] = [
        ...(Platform.OS === 'ios' ? [{ text: t('common.cancel'), style: 'cancel' as const }] : []),
        { text: t('sharedCollection.share'), onPress: () => void shareCollectionLink(collection, t) },
        {
          text: t('library.rename'),
          onPress: () => {
            setNameDraft(collection.name);
            setNameModal({ mode: 'rename', id, name: collection.name });
          },
        },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: () => setDeleteCollectionId(id),
        },
      ];
      Alert.alert(collection.name, undefined, buttons, { cancelable: true });
    },
    [collections, t],
  );

  // Each of these shows at once and is put back, with a message, if saving fails (PIN-199).
  const recipeChanges = recipeChangesFor(user?.id);

  function handleConfirmDeleteCollection() {
    if (!deleteCollectionId) return;
    if (selectedCollectionId === deleteCollectionId) setSelectedCollectionId(null);
    setNameModal(null);
    setDeleteCollectionId(null);
    deleteCollection(deleteCollectionId).catch((err) =>
      toastSaveFailed(err, t, t('library.couldNotDelete'), translateAppError(err, t)),
    );
  }

  function handleCollectionName(name: string) {
    if (nameModal?.mode === 'rename') {
      renameCollection(nameModal.id, name).catch((err) =>
        toastSaveFailed(err, t, t('library.couldNotSave'), translateAppError(err, t)),
      );
      return;
    }
    const { collection, saved } = createCollection(name);
    handleSelectCollection(collection.id);
    saved.catch((err) => {
      setSelectedCollectionId((selected) => (selected === collection.id ? null : selected));
      toastSaveFailed(err, t, t('library.couldNotCreateCollection'));
    });
  }

  const handleToggleFavorite = useCallback(
    (recipe: Recipe) => {
      recipeChanges
        .toggleFavorite(recipe)
        .catch((err) => toastSaveFailed(err, t, t('recipe.favoriteFailedTitle'), translateAppError(err, t)));
    },
    [recipeChanges, t],
  );

  function handleRenameRecipe(name: string) {
    if (!renameTarget) return;
    recipeChanges
      .rename(renameTarget, name)
      .catch((err) => toastSaveFailed(err, t, t('library.couldNotSave'), translateAppError(err, t)));
  }

  function handleConfirmDeleteRecipe() {
    if (!deleteTarget) return;
    setDeleteTarget(null);
    recipeChanges
      .remove(deleteTarget.id)
      .catch((err) => toastSaveFailed(err, t, t('library.couldNotDelete'), translateAppError(err, t)));
  }

  const openRecipe = useCallback((recipe: Recipe) => {
    router.push(`/recipe/${recipe.id}`);
  }, []);

  // Rows of photo cards in the grid, one recipe a line in the list. One list either way, so switching keeps the
  // place on the page.
  const lines = useMemo<LibraryLine[]>(() => {
    if (numColumns <= 1) return displayedRecipes.map((recipe) => ({ key: `row:${recipe.id}`, recipes: [recipe] }));
    const out: LibraryLine[] = [];
    for (let i = 0; i < displayedRecipes.length; i += numColumns) {
      const chunk = displayedRecipes.slice(i, i + numColumns);
      out.push({ key: `grid:${chunk.map((recipe) => recipe.id).join(',')}`, recipes: chunk });
    }
    return out;
  }, [displayedRecipes, numColumns]);

  const renderRecipe = useCallback(
    (recipe: Recipe, index: number, card: boolean) => (
      <RecipeCard
        key={recipe.id}
        trackId="library.recipe"
        recipe={recipe}
        index={index}
        variant={card ? 'card' : 'row'}
        onPress={() => openRecipe(recipe)}
        onLongPress={() => openRecipeMenu(recipe)}
        onMore={() => openRecipeMenu(recipe)}
        onToggleFavorite={() => handleToggleFavorite(recipe)}
      />
    ),
    [handleToggleFavorite, openRecipe, openRecipeMenu],
  );

  const renderItem = useCallback(
    ({ item, index }: { item: LibraryLine; index: number }) =>
      numColumns > 1 ? (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {item.recipes.map((recipe, i) => renderRecipe(recipe, index * numColumns + i, true))}
          {Array.from({ length: numColumns - item.recipes.length }, (_, i) => (
            <View key={`gap-${i}`} style={{ flex: 1 }} />
          ))}
        </View>
      ) : (
        renderRecipe(item.recipes[0], index, false)
      ),
    [numColumns, renderRecipe],
  );

  const searching = search.trim().length > 0;
  const resultCount = hasActiveFilters ? displayedRecipes.length : total || displayedRecipes.length;
  // The same top on every state of this page, and on the Hub, so the switch stays put.
  const top = (
    <>
      <TopBar credits={null} style={{ marginBottom: -6 }} />
      <LibraryTabs current="library" recipeCount={loading || error ? null : total || recipes.length} />
    </>
  );

  const listHeader = (
    <View style={{ gap: 14, paddingBottom: 16 }}>
      {top}
      <OfflineNote />
      {backToRecipeId ? (
        <Button
          variant="secondary"
          size="sm"
          icon="chevron-back"
          trackId="library.back_to_recipe"
          accessibilityLabel={
            typeof params.fromTitle === 'string' && params.fromTitle
              ? `${t('library.backToRecipe')}: ${params.fromTitle}`
              : undefined
          }
          onPress={goBackToRecipe}
          style={{ alignSelf: 'flex-start' }}
        >
          {t('library.backToRecipe')}
        </Button>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <HomeSearch
          value={search}
          onChange={setSearch}
          placeholder={t('home.search')}
          trackPrefix="library"
          snapLinks
        />
        <FilterButton count={sheetCount} trackId="library.filter.open" onPress={() => setFiltersOpen(true)} />
      </View>
      <LibraryChips
        favoritesOnly={favoritesOnly}
        narrowed={quick.length + selectedTags.length > 0}
        onClearFilters={clearSheet}
        onShowAll={handleShowAll}
        onShowFavorites={handleShowFavorites}
        collections={collections}
        selectedCollectionId={selectedCollectionId}
        onSelectCollection={handleSelectCollection}
        onManageCollection={handleManageCollection}
        onCreateCollection={openCreateCollection}
      />

      {savedBanner ? (
        <Notice
          tone="success"
          icon="checkmark-circle"
          message={t('library.saved')}
          action={
            <IconButton
              icon="close"
              iconSize={18}
              color={colors.success}
              label={t('common.dismiss')}
              trackId="library.saved_banner.dismiss"
              onPress={() => setSavedBanner(false)}
            />
          }
        />
      ) : null}

      {showRefreshFailed ? (
        <Notice
          tone="warning"
          icon="warning-outline"
          message={t('library.refreshFailed')}
          action={
            <Button
              variant="link"
              trackId="library.load_error.retry"
              accessibilityLabel={t('a11y.retryLoadingRecipes')}
              onPress={() => refresh()}
            >
              {t('common.retry')}
            </Button>
          }
        />
      ) : null}

      {!searching && !error ? <EventsCard /> : null}

      {verdict.cook && !searching && !error ? (
        <CookVerdictCard cook={verdict.cook} recipes={recipes} onAnswer={verdict.answer} />
      ) : null}

      <CookMonthCard card={cookMonth.card} recipes={recipes} visible={!searching && !error} onSeeRecap={cookMonth.seeRecap} />

      {atHomeOn && home.failed ? (
        <Notice
          tone="warning"
          icon="warning-outline"
          message={t('home.filter.pantryFailed')}
          action={
            <Button variant="link" trackId="library.pantry_error.retry" onPress={home.retry}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : null}

      {/* Said again whenever a search or filter changes it; not drawn, the switch has the number. */}
      <Text
        accessibilityLiveRegion="polite"
        importantForAccessibility={hasActiveFilters ? 'yes' : 'no-hide-descendants'}
        accessibilityElementsHidden={!hasActiveFilters}
        style={{ position: 'absolute', width: 1, height: 1, opacity: 0.01 }}
      >
        {t('library.recipeCount', { count: resultCount })}
      </Text>
    </View>
  );

  const collectionPendingDelete = deleteCollectionId
    ? collections.find((c) => c.id === deleteCollectionId)
    : null;

  // Until the first load for whoever is signed in comes back, the outline of the page, never "Your Library is empty".
  // Signed out, the Library has nothing to show: the onboarding gate is about to send them to sign-in.
  if (loading || !user) {
    return (
      <Screen tabScreen>
        <View style={{ paddingHorizontal: GUTTER, gap: 14 }}>{top}</View>
        <View style={{ flex: 1, overflow: 'hidden', paddingHorizontal: GUTTER, paddingTop: 14 }}>
          <LibrarySkeleton columns={numColumns} />
        </View>
      </Screen>
    );
  }

  if (error && recipes.length === 0) {
    return (
      <Screen tabScreen>
        <View style={{ paddingHorizontal: GUTTER, gap: 14 }}>{top}</View>
        <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: GUTTER, paddingBottom: 40 }}>
          <ErrorState
            trackId="library.error"
            title={t('library.loadFailedTitle')}
            body={t('list.loadFailedBody')}
            onRetry={() => void refresh()}
          />
        </View>
      </Screen>
    );
  }

  if (recipes.length === 0) {
    return (
      <Screen tabScreen>
        <View style={{ paddingHorizontal: GUTTER, gap: 14 }}>{top}</View>
        <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: GUTTER, paddingBottom: 40 }}>
          <EmptyState
            icon={<CookieMark size={36} color={colors.primaryText} />}
            title={t('library.emptyTitle')}
            body={t('library.emptyBody')}
            action={
              <Button trackId="library.empty.add_recipe" size="lg" icon="add" onPress={() => router.push('/add')}>
                {t('library.snapFirst')}
              </Button>
            }
            second={
              <Button variant="link" trackId="library.empty.from_hub" onPress={() => router.navigate('/hub')}>
                {t('states.pickFromHub')}
              </Button>
            }
          />
          {/* The fastest way in: share from the app the video is in. */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 20 }}>
            <KitIcon icon="share-outline" color={colors.primaryText} size={20} />
            <Text variant="bodySmall" tone="muted" style={{ flex: 1 }}>
              {t('snapNm.shareTip')}
            </Text>
          </View>
        </View>
      </Screen>
    );
  }

  const query = deferredSearch.trim();
  const otherFilters =
    selectedTags.length > 0 || selectedCollectionId != null || favoritesOnly || quick.length > 0;
  const onlyFilter = (on: boolean, count: number) =>
    on &&
    !query &&
    selectedTags.length + quick.length + Number(selectedCollectionId != null) + Number(favoritesOnly) ===
      count;
  const openCollection = collections.find((c) => c.id === selectedCollectionId) ?? null;

  const showAll = (
    <Button trackId="library.filters.clear" onPress={clearFilters}>
      {t('states.showAll')}
    </Button>
  );

  /** Nothing fits what was asked for: what to do about it depends on what that was (PIN-197). */
  function noResults(): ReactNode {
    if (atHomeOn && home.names?.length === 0) {
      return (
        <EmptyState
          icon="nutrition-outline"
          title={t('home.filter.pantryTitle')}
          body={t('home.filter.pantryBody')}
          action={
            <Button trackId="library.pantry_empty.open" onPress={() => router.push('/settings/pantry')}>
              {t('states.openPantry')}
            </Button>
          }
          second={
            <Button variant="link" trackId="library.filters.clear" onPress={clearFilters}>
              {t('states.showAll')}
            </Button>
          }
        />
      );
    }
    // Nothing else to blame: no recipe carries the mark yet, whatever the other filters are.
    if (quick.includes('ownVersion') && !recipes.some(isOwnVersion)) {
      return (
        <EmptyState
          icon="create-outline"
          title={t('home.filter.ownVersionTitle')}
          body={t('home.filter.ownVersionBody')}
          action={showAll}
        />
      );
    }
    if (query) {
      return (
        <EmptyState
          icon="search-outline"
          title={t('states.searchTitle', { query })}
          body={t('states.searchBody')}
          action={
            <Button
              trackId="library.no_results.search_hub"
              icon="search-outline"
              onPress={() => router.navigate({ pathname: '/hub', params: { q: query } })}
            >
              {t('states.searchHub')}
            </Button>
          }
          second={
            <Button variant="link" trackId="library.filters.clear" onPress={clearFilters}>
              {otherFilters ? t('library.clearFilters') : t('library.clearSearch')}
            </Button>
          }
        />
      );
    }
    if (openCollection && openCollection.recipeIds.length === 0 && onlyFilter(true, 1)) {
      return (
        <EmptyState
          icon="albums-outline"
          title={t('states.collectionTitle', { name: openCollection.name })}
          body={t('states.collectionBody')}
          action={
            <Button trackId="library.collection_empty.add" icon="add" onPress={() => {
                void ensureAllLoaded();
                setFillCollectionId(openCollection.id);
              }}>
              {t('states.collectionAction')}
            </Button>
          }
        />
      );
    }
    if (onlyFilter(favoritesOnly, 1)) {
      return (
        <EmptyState
          icon="heart-outline"
          title={t('library.noFavorites')}
          body={t('library.noFavoritesHint')}
          action={showAll}
        />
      );
    }
    return (
      <EmptyState
        icon="search-outline"
        title={t('library.noMatches')}
        body={t('library.noMatchesHint')}
        action={
          <Button trackId="library.filters.clear" onPress={clearFilters}>
            {t('library.clearFilters')}
          </Button>
        }
      />
    );
  }

  return (
    <Screen tabScreen>
      <FlatList
        data={lines}
        extraData={recipes}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        ItemSeparatorComponent={numColumns > 1 ? GridGap : RowGap}
        style={{ flex: 1 }}
        onScroll={handleListScroll}
        scrollEventThrottle={160}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          loadingMore && lines.length > 0 ? (
            <ActivityIndicator
              style={{ paddingVertical: 16 }}
              color={colors.primaryText}
              accessibilityLabel={t('a11y.loadingMoreRecipes')}
            />
          ) : null
        }
        ListEmptyComponent={
          hasActiveFilters ? (
            // The rest of the Library, or of the search, is still on its way, and may have it.
            loadingMore || meaning.searching || (atHomeOn && home.names == null && !home.failed) ? (
              <RecipeCardsSkeleton columns={numColumns} />
            ) : (
              <View accessibilityLiveRegion="polite">{noResults()}</View>
            )
          ) : null
        }
        contentContainerStyle={{
          paddingHorizontal: GUTTER,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={8}
        maxToRenderPerBatch={10}
        windowSize={7}
      />

      <RecipeActionsMenu
        visible={menuRecipe != null}
        recipeTitle={menuRecipe ? recipeVisibleName(menuRecipe) : ''}
        onClose={() => setMenuRecipe(null)}
        onAddToCollection={() => {
          if (!menuRecipe) return;
          setCollectionRecipe(menuRecipe);
          setMenuRecipe(null);
        }}
        onEdit={() => {
          if (!menuRecipe) return;
          const recipeId = menuRecipe.id;
          setMenuRecipe(null);
          openRecipeEditor({ signedIn: Boolean(user), recipeId });
        }}
        onRename={() => {
          if (!menuRecipe) return;
          setRenameTarget(menuRecipe);
          setMenuRecipe(null);
        }}
        onDelete={() => {
          if (!menuRecipe) return;
          setDeleteTarget(menuRecipe);
          setMenuRecipe(null);
        }}
      />

      <AddToCollectionModal
        visible={collectionRecipe != null}
        collections={collections}
        selectedIds={
          collectionRecipe ? collectionsForRecipe(collectionRecipe.id).map((c) => c.id) : []
        }
        onClose={() => setCollectionRecipe(null)}
        onCreate={createCollection}
        onSave={(ids) => {
          if (!collectionRecipe) return;
          setMembershipsForRecipe(collectionRecipe.id, ids).catch((err) =>
            toastSaveFailed(err, t, t('library.couldNotUpdateCollections')),
          );
        }}
      />

      <NameEditModal
        trackId="library.rename_recipe"
        visible={renameTarget != null}
        title={t('library.renameRecipe')}
        initialValue={renameTarget ? recipeVisibleName(renameTarget) : ''}
        placeholder={t('library.recipeNamePlaceholder')}
        onClose={() => setRenameTarget(null)}
        validate={(name) =>
          renameTarget && isRecipeNameTaken(recipes, name, renameTarget.id) ? t('library.recipeNameTaken') : null
        }
        onSave={handleRenameRecipe}
      />

      <ConfirmDialog
        trackId="library.delete_recipe_dialog"
        visible={deleteTarget != null}
        title={t('library.deleteRecipeTitle')}
        message={
          deleteTarget
            ? t('library.deleteRecipeBody', { name: recipeVisibleName(deleteTarget) })
            : ''
        }
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDeleteRecipe}
      />

      <ConfirmDialog
        trackId="library.delete_collection_dialog"
        visible={deleteCollectionId != null}
        title={t('library.deleteCollectionTitle')}
        message={
          collectionPendingDelete
            ? t('library.deleteCollectionBody', { name: collectionPendingDelete.name })
            : t('library.deleteCollectionBodyGeneric')
        }
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        onCancel={() => setDeleteCollectionId(null)}
        onConfirm={handleConfirmDeleteCollection}
      />

      <NameEditModal
        trackId="library.collection_name"
        visible={nameModal != null}
        title={
          nameModal?.mode === 'rename'
            ? t('library.renameCollection')
            : t('library.newCollection')
        }
        initialValue={nameDraft}
        placeholder={t('library.collectionNamePlaceholder')}
        onClose={() => setNameModal(null)}
        validate={(name) =>
          isCollectionNameTaken(collections, name, nameModal?.mode === 'rename' ? nameModal.id : undefined)
            ? t('library.collectionNameTaken')
            : null
        }
        onSave={handleCollectionName}
        footer={
          nameModal?.mode === 'rename' ? (
            <Button
              variant="danger"
              fullWidth
              icon="trash-outline"
              trackId="library.collection.delete"
              onPress={() => {
                setDeleteCollectionId(nameModal.id);
                setNameModal(null);
              }}
              style={{ marginTop: 24 }}
            >
              {t('library.deleteCollection')}
            </Button>
          ) : null
        }
      />
      <AddRecipesToCollectionModal
        collection={collections.find((c) => c.id === fillCollectionId) ?? null}
        recipes={recipes}
        onClose={() => setFillCollectionId(null)}
        onAdd={addRecipesToCollection}
      />
      <FilterSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        onClear={clearSheet}
        canClear={sheetCount > 0}
        count={resultCount}
        trackPrefix="library.filter"
      >
        <View>
          {RECIPE_QUICK_FILTERS.map((filter) => (
            <FilterToggle
              key={filter}
              label={t(`home.filter.${filter}`)}
              on={quick.includes(filter)}
              onToggle={() => handleToggleQuick(filter)}
              trackId={`library.quick.${filter}`}
            />
          ))}
        </View>
        <FilterChoice
          label={t('web.library.sortBy')}
          value={sort}
          onChange={setSort}
          trackPrefix="library.sort"
          options={RECIPE_SORT_OPTIONS.map((option) => ({ value: option.key, label: t(`library.sort.${option.key}`) }))}
        />
        <ShowAs layout={layout} onChange={setLayout} trackPrefix="library.layout" />
        <FilterTags
          tags={availableTags}
          selected={selectedTags}
          onToggle={handleToggleTag}
          trackId="library.tag.toggle"
        />
      </FilterSheet>
    </Screen>
  );
}

function GridGap() {
  return <View style={{ height: 12 }} />;
}

function RowGap() {
  return <View style={{ height: 10 }} />;
}

/** A one-line message above the tiles: saved, or couldn't refresh. */
function Notice({
  tone,
  icon,
  message,
  action,
}: {
  tone: 'success' | 'warning';
  icon: IconName;
  message: string;
  action: ReactNode;
}) {
  const { colors } = useThemePreference();
  const fg = tone === 'success' ? colors.success : colors.warning;
  const bg = tone === 'success' ? colors.successSoft : colors.warningSoft;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 52,
        borderRadius: Radii.inner,
        paddingStart: 14,
        paddingEnd: 4,
        backgroundColor: bg,
      }}
    >
      <KitIcon icon={icon} color={fg} size={18} />
      <Text variant="bodySmall" weight="semibold" color={fg} style={{ flex: 1 }}>
        {message}
      </Text>
      {action}
    </View>
  );
}
