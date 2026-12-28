import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import { useOffline } from '@/lib/network';
import { meaningQuery, type MeaningHit } from '@shared/lib/librarySearch';
import { createMeaningSearch } from '@shared/lib/meaningSearch';
import { wordsFindSomething } from '@shared/lib/recipeListQuery';
import type { Recipe } from '@shared/types/recipe';

/**
 * The recipes that mean what was typed (PIN-118), for `filterAndSortRecipes`. `searching`: more may be on its way, so
 * "nothing found" has to wait. Offline it asks for nothing. The web's is web/lib/library/useMeaningSearch.ts.
 */
export function useMeaningSearch(recipes: Recipe[], search: string): { hits: readonly MeaningHit[] | null; searching: boolean } {
  const offline = useOffline();
  const wanted = useMemo(
    () => (search.trim() && !offline ? meaningQuery(search, wordsFindSomething(recipes, search)) : null),
    [offline, recipes, search],
  );
  const [meaning] = useState(() => createMeaningSearch());
  const state = useSyncExternalStore(meaning.subscribe, meaning.getState, meaning.getState);
  useEffect(() => meaning.search(wanted), [meaning, wanted]);
  useEffect(() => () => meaning.stop(), [meaning]);

  if (wanted === null) return { hits: null, searching: false };
  // Asked for in the effect above, a moment after this draws.
  return { hits: state.hits, searching: state.searching || state.query !== wanted };
}
