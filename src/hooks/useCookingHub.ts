import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useKitchenProfile } from '@/hooks/useKitchenProfile';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import type { AvoidList } from '@shared/lib/avoidList';
import { EMPTY_HUB_AVOID, hubAvoidFromKey, hubAvoidKey, hubAvoidOf, type HubAvoid } from '@shared/lib/hubAvoid';
import { hubChipState, hubQuickQuery, type HubChip, type HubQuickFilter } from '@shared/lib/hubFilters';
import {
  fetchHubCards,
  fetchHubTags,
  type HubSort,
} from '@shared/lib/supabase/cookingHub';
import type { HubPlatform, RecipeCard } from '@shared/types/recipeCard';

const PAGE_SIZE = 40;
const REFRESH_PAGE_CAP = PAGE_SIZE * 3;

type LoadMode = 'replace' | 'append' | 'refresh' | 'pull';

type HubFilters = {
  search: string;
  tags: string[];
  sort: HubSort;
  platform: HubPlatform | 'all';
  quick: HubQuickFilter[];
  /** Kitchen-profile diets; matching cards come first (PIN-83). */
  diets: string[];
  /** The avoid list: allergies go last, dislikes lower (PIN-180). */
  avoid: HubAvoid;
  /** The app language: titles of cards written in another come from their translation (PIN-77). */
  language: string;
};

function dedupeAppend(current: RecipeCard[], page: RecipeCard[]): RecipeCard[] {
  const seen = new Set(current.map((card) => card.id));
  const next = [...current];
  for (const card of page) {
    if (seen.has(card.id)) continue;
    seen.add(card.id);
    next.push(card);
  }
  return next;
}

export function useCookingHub() {
  const [cards, setCards] = useState<RecipeCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [querying, setQuerying] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState(0);
  const [listEpoch, setListEpoch] = useState(0);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [sort, setSort] = useState<HubSort>('popular');
  const [platform, setPlatform] = useState<HubPlatform | 'all'>('all');
  const [quick, setQuick] = useState<HubQuickFilter[]>([]);
  const [tagChoices, setTagChoices] = useState<string[]>([]);
  const { profile: kitchen, loading: kitchenLoading, reload: reloadKitchen } = useKitchenProfile();
  const { language } = useLanguagePreference();
  const dietKey = [...kitchen.diets].sort().join(',');
  const avoidList = useMemo<AvoidList>(
    () => ({ allergies: kitchen.allergies, otherAllergies: kitchen.otherAllergies, dislikes: kitchen.dislikes }),
    [kitchen.allergies, kitchen.otherAllergies, kitchen.dislikes],
  );
  // A stable text, like dietKey, so reloading the same profile on focus doesn't run the list again.
  const avoidKey = hubAvoidKey(hubAvoidOf(avoidList));
  // Latches once the first kitchen load ends, so later focus reloads don't re-run the list.
  const [kitchenReady, setKitchenReady] = useState(false);
  useEffect(() => {
    if (!kitchenLoading) setKitchenReady(true);
  }, [kitchenLoading]);

  const requestRef = useRef(0);
  const appendLock = useRef(false);
  const hasMoreRef = useRef(false);
  const offsetRef = useRef(0);
  const loadedRef = useRef(0);
  const cardsRef = useRef<RecipeCard[]>([]);
  const hasLoadedRef = useRef(false);
  const filtersRef = useRef<HubFilters>({
    search: '',
    tags: [],
    sort: 'popular',
    platform: 'all',
    quick: [],
    diets: [],
    avoid: EMPTY_HUB_AVOID,
    language,
  });

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(timeout);
  }, [search]);

  const commitCards = useCallback((next: RecipeCard[]) => {
    cardsRef.current = next;
    loadedRef.current = next.length;
    offsetRef.current = next.length;
    setCards(next);
  }, []);

  const loadTags = useCallback(async (nextPlatform: HubPlatform | 'all') => {
    try {
      const tags = await fetchHubTags(nextPlatform);
      setTagChoices(tags);
    } catch {
      // Keep the chips already on screen if the tag query fails.
    }
  }, []);

  const run = useCallback(
    async (mode: LoadMode) => {
      if (mode === 'append') {
        if (appendLock.current || !hasMoreRef.current) return;
        appendLock.current = true;
        setLoadingMore(true);
      }

      const requestId = ++requestRef.current;
      const filters = filtersRef.current;
      const offset = mode === 'append' ? offsetRef.current : 0;
      const previousHasMore = hasMoreRef.current;
      if (mode !== 'append') hasMoreRef.current = false;
      const limit =
        mode === 'refresh' || mode === 'pull'
          ? Math.min(Math.max(loadedRef.current, PAGE_SIZE), REFRESH_PAGE_CAP)
          : PAGE_SIZE;
      const hadLoaded = hasLoadedRef.current;

      if (mode === 'replace' && hadLoaded) setQuerying(true);
      if (mode === 'pull') setRefreshing(true);
      setError(null);

      try {
        const result = await fetchHubCards({
          search: filters.search,
          tags: filters.tags,
          sort: filters.sort,
          platform: filters.platform,
          ...hubQuickQuery(filters.quick),
          diets: filters.diets,
          avoid: filters.avoid,
          language: filters.language,
          offset,
          limit,
          includeCount: mode !== 'append',
        });
        if (requestRef.current !== requestId) return;

        const next =
          mode === 'append' ? dedupeAppend(cardsRef.current, result.cards) : result.cards;
        commitCards(next);
        hasMoreRef.current = result.hasMore;
        setHasMore(result.hasMore);
        if (typeof result.total === 'number') setTotal(result.total);
        if (mode === 'replace' && hadLoaded) setListEpoch((epoch) => epoch + 1);
        hasLoadedRef.current = true;
      } catch (err) {
        if (requestRef.current !== requestId) return;
        setError(err instanceof Error ? err.message : 'Could not load the Cooking Hub.');
        if (mode !== 'append' && loadedRef.current === 0) {
          commitCards([]);
          setTotal(0);
          setHasMore(false);
          hasMoreRef.current = false;
        } else if (mode !== 'append') {
          hasMoreRef.current = previousHasMore;
        }
        hasLoadedRef.current = true;
      } finally {
        if (mode === 'append') appendLock.current = false;
        if (requestRef.current === requestId) {
          setLoading(false);
          setLoadingMore(false);
          setQuerying(false);
          setRefreshing(false);
        }
      }
    },
    [commitCards],
  );

  const tagKey = selectedTags.join('\u0001');

  useEffect(() => {
    // Wait for the kitchen profile so the first page is already in the cook's order.
    if (!kitchenReady) return;
    filtersRef.current = {
      search: debouncedSearch,
      tags: tagKey ? tagKey.split('\u0001') : [],
      sort,
      platform,
      quick,
      diets: dietKey ? dietKey.split(',') : [],
      avoid: hubAvoidFromKey(avoidKey),
      language,
    };
    void run('replace');
  }, [debouncedSearch, tagKey, sort, platform, quick, dietKey, avoidKey, language, kitchenReady, run]);

  useEffect(() => {
    void loadTags(platform);
  }, [platform, loadTags]);

  useFocusEffect(
    useCallback(() => {
      if (!hasLoadedRef.current) return;
      void run('refresh');
      void loadTags(filtersRef.current.platform);
      // Diets and the avoid list may have changed in Settings; a change re-runs the list through the effect above.
      void reloadKitchen();
    }, [loadTags, reloadKitchen, run]),
  );

  const loadMore = useCallback(() => {
    void run('append');
  }, [run]);

  const toggleTag = useCallback((tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag],
    );
  }, []);

  const toggleQuick = useCallback((filter: HubQuickFilter) => {
    setQuick((prev) => (prev.includes(filter) ? prev.filter((item) => item !== filter) : [...prev, filter]));
  }, []);

  /** A chip over the list: one tap sets the sort and the filters together. */
  const pickChip = useCallback((chip: HubChip) => {
    const state = hubChipState(chip);
    setSort(state.sort);
    setQuick(state.quick);
  }, []);

  /** Everything in the Filter sheet, back to how it starts. */
  const clearFilters = useCallback(() => {
    setSort('popular');
    setQuick([]);
    setPlatform('all');
    setSelectedTags([]);
  }, []);

  const availableTags = useMemo(() => {
    const extra = selectedTags.filter((tag) => !tagChoices.includes(tag));
    return [...extra, ...tagChoices];
  }, [selectedTags, tagChoices]);

  return {
    cards,
    loading,
    querying,
    refreshing,
    loadingMore,
    error,
    hasMore,
    total,
    listEpoch,
    /** The cook's diets, which come first. */
    diets: kitchen.diets,
    /** The cook's avoid list, for the flags on the cards. */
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
    refresh: () => run('replace'),
    pullRefresh: () => run('pull'),
    loadMore,
  };
}
