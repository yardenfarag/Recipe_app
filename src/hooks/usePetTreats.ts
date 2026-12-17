import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import type { PetKey } from '@shared/lib/petFoods';
import { fetchPetTreats, petTreatsAvailable } from '@shared/lib/supabase/cookingHub';
import type { RecipeCard } from '@shared/types/recipeCard';

/** The same pages as the Hub (useCookingHub.ts), and the most one answer holds. */
const PAGE_SIZE = 40;
const REFRESH_CAP = PAGE_SIZE * 3;

let available = false;

/** For tests: ask about the treats again. */
export function forgetPetTreats() {
  available = false;
}

/** Whether the Hub shows the way to the treats (PIN-243). False until it is known; a no is asked about again next time. */
export function usePetTreatsAvailable(): boolean {
  const [shown, setShown] = useState(available);
  useFocusEffect(
    useCallback(() => {
      if (available) {
        setShown(true);
        return;
      }
      let active = true;
      void petTreatsAvailable().then((enough) => {
        if (enough) available = true;
        if (active) setShown(enough);
      });
      return () => {
        active = false;
      };
    }, []),
  );
  return shown;
}

type List = { key: string; cards: RecipeCard[]; hasMore: boolean };

/** The Hub's treats for one pet, or for both (`null`), most saved first, with titles in the app's language. */
export function usePetTreats(pet: PetKey | null) {
  const { language, ready } = useLanguagePreference();
  const key = `${pet ?? 'all'}:${language}`;
  const [list, setList] = useState<List | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  /** Counts the readings, so an answer for the pet picked before, or from before a refresh, is dropped. */
  const request = useRef(0);
  const reading = useRef(false);

  const read = useCallback(
    async (limit: number) => {
      const mine = ++request.current;
      setFailedKey(null);
      try {
        const page = await fetchPetTreats({ pet, language, limit });
        if (request.current === mine) setList({ key, ...page });
      } catch (err) {
        console.warn('[hub] treats load failed', err);
        if (request.current === mine) setFailedKey(key);
      }
    },
    [key, language, pet],
  );

  useEffect(() => {
    if (ready) void read(PAGE_SIZE);
    return () => {
      request.current += 1;
    };
  }, [read, ready]);

  const shown = list?.key === key ? list : null;

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await read(Math.min(Math.max(shown?.cards.length ?? 0, PAGE_SIZE), REFRESH_CAP));
    setRefreshing(false);
  }, [read, shown?.cards.length]);

  const loadMore = useCallback(async () => {
    if (!shown?.hasMore || reading.current) return;
    reading.current = true;
    setLoadingMore(true);
    const mine = request.current;
    try {
      const page = await fetchPetTreats({ pet, language, offset: shown.cards.length, limit: PAGE_SIZE });
      if (request.current !== mine) return;
      const seen = new Set(shown.cards.map((card) => card.id));
      setList({ key, cards: [...shown.cards, ...page.cards.filter((card) => !seen.has(card.id))], hasMore: page.hasMore });
    } catch (err) {
      // What is on screen stays; scrolling tries again.
      console.warn('[hub] more treats failed', err);
    } finally {
      reading.current = false;
      setLoadingMore(false);
    }
  }, [key, language, pet, shown]);

  return {
    /** Null until they are read the first time. */
    cards: shown?.cards ?? null,
    failed: failedKey === key,
    refreshing,
    refresh,
    retry: useCallback(() => void read(PAGE_SIZE), [read]),
    loadingMore,
    loadMore,
  };
}
