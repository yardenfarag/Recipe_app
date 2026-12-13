import { useCallback, useEffect, useRef } from 'react';

import { useRecipes } from '@/hooks/useRecipes';
import type { Recipe } from '@shared/types/recipe';

/**
 * All of the cook's recipes, for something that picks from them (the meal plan, an event's menu): the first page
 * isn't enough. `whenLoaded` waits for the whole Library and gives it back; a page that can't be read counts as done,
 * so the picking goes on with what came. The web's is web/lib/library/useWholeLibrary.ts.
 */
export function useWholeLibrary() {
  const { recipes, loading, hasMore, error, ensureAllLoaded, refresh } = useRecipes({ paged: true });

  useEffect(() => {
    if (hasMore) void ensureAllLoaded();
  }, [ensureAllLoaded, hasMore]);

  const loaded = !loading && (!hasMore || error != null);
  const latest = useRef<Recipe[]>(recipes);
  const loadedRef = useRef(loaded);
  const waiting = useRef<(() => void)[]>([]);
  useEffect(() => {
    latest.current = recipes;
    loadedRef.current = loaded;
    if (!loaded) return;
    const ready = waiting.current;
    waiting.current = [];
    for (const resolve of ready) resolve();
  }, [loaded, recipes]);

  const whenLoaded = useCallback(async (): Promise<Recipe[]> => {
    if (!loadedRef.current) await new Promise<void>((resolve) => waiting.current.push(resolve));
    return latest.current;
  }, []);

  return { recipes, loading, loaded, refresh, whenLoaded };
}
