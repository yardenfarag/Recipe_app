"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { PetKey } from "@shared/lib/petFoods";
import { fetchPetTreats, petTreatsAvailable } from "@shared/lib/supabase/cookingHub";
import type { RecipeCard } from "@shared/types/recipeCard";

import { useLanguage } from "@/components/LanguageProvider";

/** The same pages as the Hub (useHub.ts), and the most one answer holds. */
const PAGE_SIZE = 40;
const REFRESH_CAP = PAGE_SIZE * 3;

type List = { cards: RecipeCard[]; hasMore: boolean };

/**
 * The lists already read, by pet and language, kept while the tab is open: going between the pets and coming Back from a
 * recipe show the same cards at once, then check them again quietly. The same for everyone, so not kept per account.
 */
const kept = new Map<string, List>();
let available: boolean | null = null;

/** For tests: forget what was read. */
export function resetPetTreats() {
  kept.clear();
  available = null;
}

/** Whether the Hub shows the way to the treats. False until it is known; a no is asked about again next time. */
export function usePetTreatsAvailable(): boolean {
  const [shown, setShown] = useState(available === true);
  useEffect(() => {
    if (available) return;
    let cancelled = false;
    void petTreatsAvailable().then((enough) => {
      available = enough;
      if (!cancelled) setShown(enough);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return shown;
}

/** The Hub's treats for one pet, or for both (`null`), most saved first, with titles in the app's language. */
export function usePetTreats(pet: PetKey | null) {
  const { language } = useLanguage();
  const key = `${pet ?? "all"}:${language}`;
  const [lists, setLists] = useState<{ key: string; list: List } | null>(null);
  const [failed, setFailed] = useState<{ key: string; more: boolean } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const shownKey = useRef(key);

  useEffect(() => {
    shownKey.current = key;
    let cancelled = false;
    const limit = Math.min(Math.max(kept.get(key)?.cards.length ?? 0, PAGE_SIZE), REFRESH_CAP);
    fetchPetTreats({ pet, language, limit }).then(
      (list) => {
        kept.set(key, list);
        if (cancelled) return;
        setLists({ key, list });
        setFailed(null);
      },
      () => !cancelled && setFailed({ key, more: false }),
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, key, language, pet]);

  const list = (lists?.key === key ? lists.list : null) ?? kept.get(key) ?? null;
  const failure = failed?.key === key ? failed : null;

  const reading = useRef(false);
  const loadMore = useCallback(async () => {
    const before = kept.get(key);
    if (!before?.hasMore || reading.current) return;
    reading.current = true;
    setLoadingMore(true);
    setFailed(null);
    try {
      const page = await fetchPetTreats({ pet, language, offset: before.cards.length, limit: PAGE_SIZE });
      const seen = new Set(before.cards.map((card) => card.id));
      const next = { cards: [...before.cards, ...page.cards.filter((card) => !seen.has(card.id))], hasMore: page.hasMore };
      kept.set(key, next);
      if (shownKey.current === key) setLists({ key, list: next });
    } catch {
      if (shownKey.current === key) setFailed({ key, more: true });
    } finally {
      reading.current = false;
      setLoadingMore(false);
    }
  }, [key, language, pet]);

  const retry = useCallback(() => {
    if (failure?.more) return void loadMore();
    setFailed(null);
    setAttempt((n) => n + 1);
  }, [failure?.more, loadMore]);

  return {
    /** Null while they load the first time, and when they couldn't be read. */
    cards: list?.cards ?? null,
    hasMore: list?.hasMore ?? false,
    failed: failure !== null,
    loadingMore,
    loadMore,
    retry,
  };
}
