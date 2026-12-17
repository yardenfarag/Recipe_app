import { useCallback, useEffect, useMemo, useRef } from 'react';

import { useRecipes } from '@/hooks/useRecipes';
import { isPetTreat } from '@shared/lib/petTreats';
import type { Recipe } from '@shared/types/recipe';

/**
 * All of the cook's recipes but treats for pets (PIN-243), for something that picks from them (the meal plan, an event's menu): the first page
 * isn't enough. `whenLoaded` waits for the whole Library and gives it back; a page that can't be read counts as done,
 * so the picking goes on with what came. The web's is web/lib/library/useWholeLibrary.ts.
 * `isComplete` says whether that was everything; when it wasn't, `whenLoaded` also starts reading the rest again.
 */
export function useWholeLibrary() {
  const { recipes: saved, loading, hasMore, error, ensureAllLoaded, refresh } = useRecipes({ paged: true });
  const recipes = useMemo(() => saved.filter((recipe) => !isPetTreat(recipe)), [saved]);

  useEffect(() => {
    if (hasMore) void ensureAllLoaded();
  }, [ensureAllLoaded, hasMore]);

  const loaded = !loading && (!hasMore || error != null);
  const latest = useRef<Recipe[]>(recipes);
  const loadedRef = useRef(loaded);
  const complete = loaded && !hasMore && error == null;
  const completeRef = useRef(complete);
  const readRest = useRef<() => void>(() => undefined);
  const waiting = useRef<(() => void)[]>([]);
  useEffect(() => {
    latest.current = recipes;
    loadedRef.current = loaded;
    completeRef.current = complete;
    readRest.current = () => void (hasMore ? ensureAllLoaded() : refresh());
    if (!loaded) return;
    const ready = waiting.current;
    waiting.current = [];
    for (const resolve of ready) resolve();
  }, [complete, ensureAllLoaded, hasMore, loaded, recipes, refresh]);

  const whenLoaded = useCallback(async (): Promise<Recipe[]> => {
    if (!loadedRef.current) await new Promise<void>((resolve) => waiting.current.push(resolve));
    if (!completeRef.current) readRest.current();
    return latest.current;
  }, []);
  const isComplete = useCallback(() => completeRef.current, []);

  return { recipes, loading, loaded, refresh, whenLoaded, isComplete };
}
