import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  withSequence,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useTranslation } from 'react-i18next';

import { AddToCollectionModal } from '@/components/AddToCollectionModal';
import { AddRecipesToCollectionModal } from '@/components/AddRecipesToCollectionModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CookieMark } from '@/components/CookieMark';
import { CookVerdictCard } from '@/components/CookVerdictCard';
import { FridgeMatchModal } from '@/components/FridgeMatchModal';
import { LibraryLayoutToggle } from '@/components/LibraryLayoutToggle';
import { TonightsPick, useTonightsPick } from '@/components/LibraryTiles';
import { NameEditModal } from '@/components/NameEditModal';
import { OfflineNote } from '@/components/OfflineNote';
import { LibrarySkeleton, RecipeCardsSkeleton } from '@/components/PageSkeletons';
import { RecipeActionsMenu } from '@/components/RecipeActionsMenu';
import { LibrarySearchBar, RecipeLibraryToolbar } from '@/components/RecipeLibraryToolbar';
import { RecipeListRow } from '@/components/RecipeListRow';
import { Screen } from '@/components/Screen';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { TopBar } from '@/components/ui/TopBar';
import { LibraryTabs } from '@/components/LibraryTabs';
import { useTonightPlanned } from '@/hooks/useTonightPlanned';
import { KitIcon, Radii, type IconName } from '@/components/ui/tokens';
import { useAuth } from '@/hooks/useAuth';
import { useCollections } from '@/hooks/useCollections';
import { useCookVerdict } from '@/hooks/useCookVerdict';
import { useLibraryLayout } from '@/hooks/useLibraryLayout';
import { useSavedPantry } from '@/hooks/usePantry';
import { useRecipes } from '@/hooks/useRecipes';
import { useStaples } from '@/hooks/useStaples';
import { useThemePreference } from '@/hooks/useThemePreference';
import { useTypography } from '@/hooks/useTypography';
import { announce } from '@/lib/a11y';
import { alertSaveFailed } from '@/lib/failureText';
import { removeGuestRecipe, renameGuestRecipe } from '@/lib/guestRecipes';
import { useOffline } from '@/lib/network';
import { openRecipeEditor } from '@/lib/openRecipeEditor';
import { logLibraryFirstShown } from '@/lib/startTiming';
import { rankCookTonight } from '@shared/lib/cookTonight';
import {
  applyQuickFilters,
  filterAndSortRecipes,
  isRecipeLibraryFiltered,
  RecipeSortKey,
  toggleQuickFilter,
  type RecipeQuickFilter,
} from '@shared/lib/recipeListQuery';
import { collectLibraryTags } from '@shared/lib/recipeTags';
import { upsertRecipeTranslation } from '@shared/lib/supabase/recipeTranslations';
import { deleteRecipe, renameRecipe } from '@shared/lib/supabase/recipes';
import { COOK_TONIGHT_LIMITS, pickHomeNames, pickPantry } from '@shared/lib/tonightsPick';
import { translateAppError, UserFacingError } from '@shared/lib/translateAppError';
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

/** The page's side gutter. */
const GUTTER = 16;

/**
 * The Library (Night Market, PIN-177; the web's Library, phone size). Top to bottom: the bar with the logo and the
 * credits, the search bar, tonight's pick with what was cooked this week and the shopping list, then "Your recipes"
 * with its filters and the recipes as photo cards or rows.
 */
export default function HomeScreen() {
  const { t } = useTranslation();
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
    patchRecipe,
    removeRecipe,
    toggleFavorite,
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
  const type = useTypography();
  const { user } = useAuth();
  const { layout, numColumns, toggleLayout } = useLibraryLayout('grid');
  const reduceMotion = useReducedMotion();
  const skipItemEnter = useRef(false);
  const flipping = useRef(false);
  const pendingFlipIn = useRef(false);
  const flipRotation = useSharedValue(0);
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
  const [cookTonight, setCookTonight] = useState(false);
  const [fridgeOpen, setFridgeOpen] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [fillCollectionId, setFillCollectionId] = useState<string | null>(null);
  const [nameModal, setNameModal] = useState<CollectionNameModalState>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [menuRecipe, setMenuRecipe] = useState<Recipe | null>(null);
  const [collectionRecipe, setCollectionRecipe] = useState<Recipe | null>(null);
  const [renameTarget, setRenameTarget] = useState<Recipe | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Recipe | null>(null);
  const [deletingRecipe, setDeletingRecipe] = useState(false);
  const [deleteCollectionId, setDeleteCollectionId] = useState<string | null>(null);
  const [deletingCollection, setDeletingCollection] = useState(false);
  const deferredSearch = useDeferredValue(search);
  const isSearchPending = search !== deferredSearch;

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

  const displayedRecipes = useMemo(() => {
    const filtered = applyQuickFilters(
      filterAndSortRecipes(recipes, {
        searchQuery: deferredSearch,
        sort,
        selectedTags,
        recipeIdAllowlist: collectionAllowlist,
      }),
      quick,
    );
    if (cookTonight) {
      return rankCookTonight(filtered, { ...COOK_TONIGHT_LIMITS, favoritesOnly });
    }
    if (!favoritesOnly) return filtered;
    return filtered.filter((r) => r.is_favorite === true);
  }, [recipes, deferredSearch, sort, selectedTags, collectionAllowlist, favoritesOnly, cookTonight, quick]);

  const hasActiveFilters =
    isRecipeLibraryFiltered(deferredSearch, sort, selectedTags, selectedCollectionId) ||
    favoritesOnly ||
    cookTonight ||
    quick.length > 0;

  // What's at home (PIN-195), from the last pantry read on this phone: the Library never reads it itself, so a visit
  // costs no extra request. Without one, tonight's pick is as before.
  const { items: pantryItems, ready: pantryReady } = useSavedPantry();
  const { staples } = useStaples();
  const [pantryNow] = useState(() => new Date());
  const pickHome = useMemo(() => pickPantry(pantryItems, staples, pantryNow), [pantryItems, staples, pantryNow]);
  const homeNames = useMemo(() => pickHomeNames(pickHome), [pickHome]);
  // Tonight's pick, as on the web.
  const { pick: suggested, another } = useTonightsPick(recipes, homeNames, pantryReady);
  // A dinner planned for today wins over the suggestion (PIN-77).
  const planned = useTonightPlanned(recipes);
  const pick = planned ?? suggested;
  // "How did it turn out?" about something cooked in the past few days (PIN-193).
  const verdict = useCookVerdict(user?.id ?? null);
  // Filtered to what was cooked, the cards show the cook's own photos: a shelf of their dishes.
  const ownPhotos = quick.includes('cooked');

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
    setCookTonight(false);
    setQuick([]);
  }, []);

  const handleToggleTag = useCallback((tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  }, []);

  const handleToggleQuick = useCallback((filter: RecipeQuickFilter) => {
    setQuick((prev) => toggleQuickFilter(prev, filter));
  }, []);

  const handleShowAll = useCallback(() => {
    setQuick([]);
    setFavoritesOnly(false);
    setCookTonight(false);
  }, []);

  const endFlip = useCallback(() => {
    flipping.current = false;
  }, []);

  const swapLayout = useCallback(() => {
    pendingFlipIn.current = true;
    toggleLayout();
  }, [toggleLayout]);

  const handleToggleLayout = useCallback(() => {
    if (flipping.current) return;
    skipItemEnter.current = true;
    if (reduceMotion) {
      toggleLayout();
      return;
    }
    flipping.current = true;
    flipRotation.value = withTiming(
      90,
      { duration: 220, easing: Easing.in(Easing.cubic) },
      (finished) => {
        'worklet';
        if (!finished) {
          scheduleOnRN(endFlip);
          return;
        }
        scheduleOnRN(swapLayout);
      },
    );
  }, [endFlip, flipRotation, reduceMotion, swapLayout, toggleLayout]);

  useEffect(() => {
    if (!pendingFlipIn.current) return;
    pendingFlipIn.current = false;
    flipRotation.value = withSequence(
      withTiming(-90, { duration: 0 }),
      withTiming(
        0,
        { duration: 400, easing: Easing.bezier(0.22, 1, 0.36, 1) },
        (finished) => {
          'worklet';
          if (finished) scheduleOnRN(endFlip);
        },
      ),
    );
  }, [endFlip, flipRotation, layout]);

  const flipStyle = useAnimatedStyle(() => {
    const abs = Math.abs(flipRotation.value);
    return {
      opacity: interpolate(abs, [0, 70, 90], [1, 1, 0]),
      transform: [
        { perspective: 1400 },
        { rotateY: `${flipRotation.value}deg` },
        { scale: interpolate(abs, [0, 90], [1, 0.94]) },
      ],
    };
  });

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

      Alert.alert(collection.name, undefined, [
        { text: t('common.cancel'), style: 'cancel' },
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
      ]);
    },
    [collections, t],
  );

  const handleConfirmDeleteCollection = useCallback(async () => {
    if (!deleteCollectionId) return;
    setDeletingCollection(true);
    try {
      await deleteCollection(deleteCollectionId);
      if (selectedCollectionId === deleteCollectionId) setSelectedCollectionId(null);
      setNameModal(null);
      setDeleteCollectionId(null);
    } catch (err) {
      alertSaveFailed(err, t, t('library.couldNotDelete'), translateAppError(err, t));
    } finally {
      setDeletingCollection(false);
    }
  }, [deleteCollection, deleteCollectionId, selectedCollectionId, t]);

  const handleToggleFavorite = useCallback(
    async (recipe: Recipe) => {
      try {
        await toggleFavorite(recipe);
      } catch (err) {
        alertSaveFailed(err, t, t('recipe.favoriteFailedTitle'), translateAppError(err, t));
      }
    },
    [t, toggleFavorite],
  );

  const handleRenameRecipe = useCallback(
    async (name: string) => {
      if (!renameTarget) return;
      const trimmed = name.trim();
      if (!trimmed) throw new UserFacingError(t('library.recipeNameRequired'));
      if (isRecipeNameTaken(recipes, trimmed, renameTarget.id)) {
        throw new UserFacingError(t('library.recipeNameTaken'));
      }

      if (renameTarget.id.startsWith('guest-')) {
        const updated = await renameGuestRecipe(renameTarget.id, trimmed);
        if (!updated) throw new UserFacingError(t('library.recipeNotFound'));
        patchRecipe(renameTarget.id, {
          title: trimmed,
          display_title: trimmed,
          translations: updated.translations,
        });
        return;
      }

      await renameRecipe(renameTarget.id, trimmed);

      const translations = renameTarget.translations
        ? Object.fromEntries(
            Object.entries(renameTarget.translations).map(([code, content]) => [
              code,
              { ...content, title: trimmed },
            ]),
          )
        : undefined;

      if (translations) {
        await Promise.all(
          Object.entries(translations).map(([code, content]) =>
            upsertRecipeTranslation(renameTarget.id, code, content),
          ),
        );
      }

      patchRecipe(renameTarget.id, {
        title: trimmed,
        display_title: trimmed,
        translations,
      });
    },
    [patchRecipe, recipes, renameTarget, t],
  );

  const handleConfirmDeleteRecipe = useCallback(async () => {
    if (!deleteTarget) return;
    setDeletingRecipe(true);
    try {
      if (deleteTarget.id.startsWith('guest-')) {
        await removeGuestRecipe(deleteTarget.id);
      } else {
        await deleteRecipe(deleteTarget.id);
      }
      removeRecipe(deleteTarget.id);
      setDeleteTarget(null);
      refresh();
    } catch (err) {
      alertSaveFailed(err, t, t('library.couldNotDelete'), translateAppError(err, t));
    } finally {
      setDeletingRecipe(false);
    }
  }, [deleteTarget, refresh, removeRecipe, t]);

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
      <RecipeListRow
        key={recipe.id}
        trackId="library.recipe"
        recipe={recipe}
        index={index}
        variant={card ? 'card' : 'row'}
        animateEnter={!skipItemEnter.current}
        preferOwnPhoto={ownPhotos}
        onPress={() => openRecipe(recipe)}
        onLongPress={() => openRecipeMenu(recipe)}
        onMore={() => openRecipeMenu(recipe)}
        onToggleFavorite={() => handleToggleFavorite(recipe)}
      />
    ),
    [handleToggleFavorite, openRecipe, openRecipeMenu, ownPhotos],
  );

  const renderItem = useCallback(
    ({ item, index }: { item: LibraryLine; index: number }) => (
      <Animated.View collapsable={false} style={flipStyle}>
        {numColumns > 1 ? (
          <View style={{ flexDirection: 'row', gap: 12 }}>
            {item.recipes.map((recipe, i) => renderRecipe(recipe, index * numColumns + i, true))}
            {Array.from({ length: numColumns - item.recipes.length }, (_, i) => (
              <View key={`gap-${i}`} style={{ flex: 1 }} />
            ))}
          </View>
        ) : (
          renderRecipe(item.recipes[0], index, false)
        )}
      </Animated.View>
    ),
    [flipStyle, numColumns, renderRecipe],
  );

  const searching = search.trim().length > 0;
  const resultCount = hasActiveFilters ? displayedRecipes.length : total || displayedRecipes.length;
  const countWords = t('library.recipeCount', {
    count: resultCount,
  });

  const listHeader = (
    <View style={{ gap: 16, paddingBottom: 16 }}>
      <TopBar />
      <LibraryTabs current="library" />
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
      <LibrarySearchBar value={search} onChange={setSearch} />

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

      {verdict.cook && !searching && !error ? (
        <CookVerdictCard cook={verdict.cook} recipes={recipes} onAnswer={verdict.answer} />
      ) : null}

      {/* Tonight's pick steps aside while searching, so what was typed and what it found sit together. */}
      {searching || error ? null : <TonightsPick pick={pick} planned={planned != null} onAnother={planned ? null : another} pantry={pickHome} />}

      <View style={{ gap: 14, marginTop: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, flexShrink: 1 }}>
            <Text variant="h2" numberOfLines={1} style={{ fontSize: 24, flexShrink: 1 }}>
              {t('library.title')}
            </Text>
            <Text
              accessibilityLabel={countWords}
              accessibilityLiveRegion="polite"
              tone="muted"
              style={[
                type.variant('h2'),
                { fontSize: 24, fontVariant: ['tabular-nums'] },
                isSearchPending ? { opacity: 0.6 } : null,
              ]}
            >
              {resultCount}
            </Text>
          </View>
          <LibraryLayoutToggle layout={layout} onChange={handleToggleLayout} />
        </View>

        <RecipeLibraryToolbar
          sort={sort}
          onSortChange={setSort}
          quick={quick}
          onToggleQuick={handleToggleQuick}
          onShowAll={handleShowAll}
          favoritesOnly={favoritesOnly}
          onToggleFavorites={() => setFavoritesOnly((v) => !v)}
          cookTonight={cookTonight}
          onToggleCookTonight={() => setCookTonight((v) => !v)}
          onFridgeMatch={() => {
            void ensureAllLoaded().then(() => setFridgeOpen(true));
          }}
          availableTags={availableTags}
          selectedTags={selectedTags}
          onToggleTag={handleToggleTag}
          onClearTags={() => setSelectedTags([])}
          collections={collections.map((c) => ({ id: c.id, name: c.name }))}
          selectedCollectionId={selectedCollectionId}
          onSelectCollection={setSelectedCollectionId}
          onManageCollection={handleManageCollection}
          onCreateCollection={openCreateCollection}
        />
      </View>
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
        {/* The same header as the list, so the switch to the Hub stays put and is there with no recipes too. */}
        <View style={{ paddingHorizontal: GUTTER, gap: 16 }}>
          <TopBar />
          <LibraryTabs current="library" />
        </View>
        <View style={{ flex: 1, overflow: 'hidden', paddingHorizontal: GUTTER, paddingTop: 16 }}>
          <LibrarySkeleton columns={numColumns} />
        </View>
      </Screen>
    );
  }

  if (error && recipes.length === 0) {
    return (
      <Screen tabScreen>
        {/* The same header as the list, so the switch to the Hub stays put and is there with no recipes too. */}
        <View style={{ paddingHorizontal: GUTTER, gap: 16 }}>
          <TopBar />
          <LibraryTabs current="library" />
        </View>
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
        {/* The same header as the list, so the switch to the Hub stays put and is there with no recipes too. */}
        <View style={{ paddingHorizontal: GUTTER, gap: 16 }}>
          <TopBar />
          <LibraryTabs current="library" />
        </View>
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
    selectedTags.length > 0 || selectedCollectionId != null || favoritesOnly || cookTonight || quick.length > 0;
  const onlyFilter = (on: boolean, count: number) =>
    on &&
    !query &&
    selectedTags.length + quick.length + Number(selectedCollectionId != null) + Number(favoritesOnly) + Number(cookTonight) ===
      count;
  const openCollection = collections.find((c) => c.id === selectedCollectionId) ?? null;

  const showAll = (
    <Button trackId="library.filters.clear" onPress={clearFilters}>
      {t('states.showAll')}
    </Button>
  );

  /** Nothing fits what was asked for: what to do about it depends on what that was (PIN-197). */
  function noResults(): ReactNode {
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
    if (onlyFilter(quick.includes('cooked'), 1)) {
      return (
        <EmptyState
          icon="restaurant-outline"
          title={t('states.cookedTitle')}
          body={t('states.cookedBody')}
          action={
            pick ? (
              <Button trackId="library.cooked_empty.cook_pick" onPress={() => router.push(`/recipe/${pick.id}?cook=1`)}>
                {t('states.cookedAction')}
              </Button>
            ) : (
              showAll
            )
          }
        />
      );
    }
    if (cookTonight) {
      return (
        <EmptyState
          icon="flame-outline"
          title={t('library.noCookTonight')}
          body={t('library.noCookTonightHint')}
          action={showAll}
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
            // The rest of the Library is still on its way, and may have it.
            loadingMore ? (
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
        onSave={async (ids) => {
          if (!collectionRecipe) return;
          await setMembershipsForRecipe(collectionRecipe.id, ids);
        }}
      />

      <NameEditModal
        trackId="library.rename_recipe"
        visible={renameTarget != null}
        title={t('library.renameRecipe')}
        initialValue={renameTarget ? recipeVisibleName(renameTarget) : ''}
        placeholder={t('library.recipeNamePlaceholder')}
        onClose={() => setRenameTarget(null)}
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
        loading={deletingRecipe}
        onCancel={() => {
          if (!deletingRecipe) setDeleteTarget(null);
        }}
        onConfirm={() => void handleConfirmDeleteRecipe()}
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
        loading={deletingCollection}
        onCancel={() => {
          if (!deletingCollection) setDeleteCollectionId(null);
        }}
        onConfirm={() => void handleConfirmDeleteCollection()}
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
        onSave={async (name) => {
          if (!nameModal) return;
          const trimmed = name.trim();
          if (!trimmed) {
            throw new UserFacingError(t('library.collectionNameRequired'));
          }
          const excludeId = nameModal.mode === 'rename' ? nameModal.id : undefined;
          if (isCollectionNameTaken(collections, trimmed, excludeId)) {
            throw new UserFacingError(t('library.collectionNameTaken'));
          }
          if (nameModal.mode === 'create') {
            const created = await createCollection(trimmed);
            setSelectedCollectionId(created.id);
          } else {
            await renameCollection(nameModal.id, trimmed);
          }
        }}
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
      <FridgeMatchModal
        visible={fridgeOpen}
        recipes={recipes}
        onClose={() => setFridgeOpen(false)}
      />
    </Screen>
  );
}

function GridGap() {
  return <View style={{ height: 20 }} />;
}

function RowGap() {
  return <View style={{ height: 12 }} />;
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
