import { useFocusEffect } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { backfillRecipeThumbnails } from '@/lib/backfillRecipeThumbnails';
import { getGuestRecipes } from '@/lib/guestRecipes';
import { isOffline } from '@/lib/network';
import {
  forgetSavedRecipe,
  keepOnlyLanguage,
  libraryKey,
  needsWholeRead,
  patchSavedRecipe,
  readFirstPage,
  readNextPage,
  readWholeLibrary,
  type LibraryData,
} from '@/lib/recipeCache';
import { normalizeRecipes, toggleRecipeFavorite } from '@/lib/recipeFavorites';
import { withDisplayTitles } from '@shared/lib/recipeDisplayTitle';
import { Recipe } from '@shared/types/recipe';

type UseRecipesOptions = {
  /** Show the Library from its first page on. Without it, the caller wants every recipe, and `loading` waits for them. */
  paged?: boolean;
};

const NO_RECIPES: Recipe[] = [];
/** Cache-key stand-in for someone without an account; their recipes are on the phone already. */
const GUEST = 'guest';
/** How long the first page has the connection to itself before the rest of the Library is read for offline use. */
const WHOLE_READ_DELAY_MS = 3000;

async function readGuestLibrary(language: string): Promise<LibraryData> {
  // A guest's translations are already on the recipe (device storage).
  const recipes = withDisplayTitles(await backfillRecipeThumbnails(normalizeRecipes(await getGuestRecipes())), language);
  return { recipes, total: recipes.length, wholeAt: Date.now() };
}

/**
 * The current person's recipes: an account's from the phone's saved copy at once (src/lib/recipeCache.ts, PIN-198),
 * then from the server; a guest's from device storage. Read again whenever the screen regains focus (e.g. after
 * saving a recipe) and when the connection comes back. Every screen shares one copy.
 *
 * Waits for guest→cloud migration to finish so the library does not flash empty.
 * `loading` is true only while there is nothing to show yet: an empty list then means an empty Library.
 */
export function useRecipes(options?: UseRecipesOptions) {
  const wantsAll = !options?.paged;
  const { user, loading: authLoading, migrationStatus } = useAuth();
  const userId = user?.id ?? null;
  const { language } = useLanguagePreference();
  // Not as a guest while the saved session is still being read: that would show an empty Library first.
  const ready = !authLoading && !(userId && migrationStatus === 'running');

  const query = useQuery({
    queryKey: libraryKey(userId ?? GUEST, language),
    queryFn: () => (userId ? readFirstPage(userId, language) : readGuestLibrary(language)),
    enabled: ready,
    // After a language change, the Library in the old language stays until the new one is here. Never another account's.
    placeholderData: (previous: LibraryData | undefined, from) =>
      from?.queryKey[2] === (userId ?? GUEST) ? previous : undefined,
  });
  const { data, refetch, isPlaceholderData } = query;
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<unknown>(null);

  const complete = data ? !userId || data.recipes.length >= data.total : false;
  const hasMore = Boolean(data) && !complete;

  const refresh = useCallback(async () => {
    setMoreError(null);
    await refetch({ cancelRefetch: false });
  }, [refetch]);

  useFocusEffect(
    useCallback(() => {
      if (ready) void refresh();
    }, [ready, refresh]),
  );

  const more = useCallback(async (read: () => Promise<void>) => {
    setLoadingMore(true);
    setMoreError(null);
    try {
      await read();
    } catch (err) {
      setMoreError(err);
    } finally {
      setLoadingMore(false);
    }
  }, []);

  const loadMore = useCallback(() => {
    if (!userId || isPlaceholderData || !hasMore || loadingMore) return;
    void more(() => readNextPage(userId, language));
  }, [hasMore, isPlaceholderData, language, loadingMore, more, userId]);

  const ensureAllLoaded = useCallback(async () => {
    if (!userId || isPlaceholderData || !hasMore) return;
    await more(() => readWholeLibrary(userId, language));
  }, [hasMore, isPlaceholderData, language, more, userId]);

  // A caller that wants every recipe reads the rest at once.
  useEffect(() => {
    if (wantsAll && hasMore) void ensureAllLoaded();
  }, [ensureAllLoaded, hasMore, wantsAll]);

  // The rest is also read quietly once a day, so the whole Library opens offline.
  const wholeDue = Boolean(userId && data && !isPlaceholderData && query.isFetchedAfterMount && needsWholeRead(data));
  useEffect(() => {
    if (!userId || !wholeDue) return;
    const timer = setTimeout(() => {
      // A failed read leaves what is here; the next visit tries again.
      if (!isOffline()) void readWholeLibrary(userId, language).catch(() => undefined);
    }, WHOLE_READ_DELAY_MS);
    return () => clearTimeout(timer);
  }, [language, userId, wholeDue]);

  // One language is enough on the phone.
  const fresh = Boolean(data) && !isPlaceholderData;
  useEffect(() => {
    if (userId && fresh) keepOnlyLanguage(userId, language);
  }, [fresh, language, userId]);

  const patchRecipe = useCallback(
    (id: string, patch: Partial<Recipe>) => patchSavedRecipe(userId ?? GUEST, id, patch),
    [userId],
  );

  const removeRecipe = useCallback((id: string) => forgetSavedRecipe(userId ?? GUEST, id), [userId]);

  const toggleFavorite = useCallback(
    async (recipe: Recipe) => {
      const previous = recipe.is_favorite === true;
      const next = !previous;
      patchRecipe(recipe.id, { is_favorite: next });
      try {
        await toggleRecipeFavorite(recipe, next);
        // Again, now that the server has it: a read that started before the save finished still carries the old heart.
        patchRecipe(recipe.id, { is_favorite: next });
      } catch (err) {
        patchRecipe(recipe.id, { is_favorite: previous });
        throw err;
      }
    },
    [patchRecipe],
  );

  const error: unknown = query.error ?? moreError;
  return {
    recipes: data?.recipes ?? NO_RECIPES,
    loading: authLoading || (!data && !query.error) || (wantsAll && hasMore && !error),
    loadingMore,
    hasMore,
    total: data?.total ?? 0,
    /** True until the server has answered: what is shown is the phone's saved copy. */
    fromSavedCopy: !query.isFetchedAfterMount,
    error,
    refresh,
    loadMore,
    ensureAllLoaded,
    patchRecipe,
    removeRecipe,
    toggleFavorite,
  };
}
