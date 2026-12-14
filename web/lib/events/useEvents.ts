"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { candidateFinder, createEventStore, type EventRecipes, type EventStore, type HostKitchen } from "@shared/lib/events/eventStore";
import { viewMenu, type MenuView } from "@shared/lib/events/menu";
import { perUser } from "@shared/lib/perUser";
import type { CookEvent } from "@shared/types/event";

import { useAuth } from "@/components/AuthProvider";
import { useLanguage } from "@/components/LanguageProvider";
import { useWholeLibrary } from "@/lib/library/useWholeLibrary";

/** The signed-in person's events, one copy for every screen. Changes show at once (PIN-199). */
const eventsFor = perUser(createEventStore);

const never = () => () => undefined;
const nothing = () => null;
const NO_RECIPES: EventRecipes = { cards: {}, allergens: null };
const noRecipes = () => NO_RECIPES;

/** The person's events (PIN-223), read again each time a screen that shows them opens. `events` is null until then. */
export function useEvents(wanted = true): { store: EventStore | null; events: CookEvent[] | null; failed: boolean; retry: () => void } {
  const userId = useAuth().user?.id;
  const store = useMemo(() => (userId ? eventsFor(userId) : null), [userId]);
  const events = useSyncExternalStore(store?.subscribe ?? never, store?.get ?? nothing, nothing);
  const [attempt, setAttempt] = useState(0);
  const [failedFor, setFailedFor] = useState<EventStore | null>(null);

  useEffect(() => {
    if (!store || !wanted) return;
    let cancelled = false;
    store.refresh().then(
      () => !cancelled && setFailedFor(null),
      () => !cancelled && setFailedFor(store),
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, store, wanted]);

  const retry = useCallback(() => {
    setFailedFor(null);
    setAttempt((n) => n + 1);
  }, []);
  // Events from a moment ago are still good to show.
  return { store, events, failed: events == null && failedFor != null && failedFor === store, retry };
}

const EMPTY_VIEW: MenuView = { courses: [], dishes: [], notes: [], warnings: [] };

/**
 * One event with its menu: the recipes behind its dishes, how much of each to make and who it suits. `reading`: those
 * recipes aren't all known yet, so nothing is said about the menu as a whole. `recipesFailed`: they couldn't be read.
 */
export function useEvent(id: string) {
  const { language } = useLanguage();
  const { store, events, failed, retry } = useEvents();
  const { recipes, loaded: libraryLoaded, whenLoaded, isComplete } = useWholeLibrary();
  const event = useMemo(() => events?.find((one) => one.id === id) ?? null, [events, id]);
  const known = useSyncExternalStore(store?.recipes.subscribe ?? never, store?.recipes.get ?? noRecipes, noRecipes);

  const dishes = event?.dishes;
  const dishIds = dishes?.map((dish) => dish.cardId ?? dish.recipeId ?? "").join() ?? null;
  const [read, setRead] = useState<{ ids: string | null; failed: boolean }>({ ids: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  // The host may change one of their own recipes while this stays open: what it contains is then read again.
  const ownFood = useMemo(() => {
    const own = new Set(dishes?.map((dish) => dish.recipeId));
    return JSON.stringify(recipes.filter((recipe) => own.has(recipe.id)).map((recipe) => [recipe.id, recipe.ingredients?.map((row) => row.name)]));
  }, [dishes, recipes]);
  useEffect(() => {
    if (!store || dishIds == null) return;
    let cancelled = false;
    store.readRecipes(store.find(id)?.dishes ?? [], language).then(
      () => !cancelled && setRead({ ids: dishIds, failed: false }),
      () => !cancelled && setRead({ ids: dishIds, failed: true }),
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, dishIds, id, language, ownFood, store]);

  const finder = useMemo(() => candidateFinder({ recipes, language }, known), [known, language, recipes]);
  const view = useMemo(() => (event ? viewMenu(event, finder) : EMPTY_VIEW), [event, finder]);
  const everyDishKnown = view.dishes.every((dish) => dish.candidate);
  // Without the allergens every dish of the host's own would look unchecked.
  const checked = view.dishes.length === 0 || known.allergens != null;
  const reading = !read.failed && (!checked || (!everyDishKnown && (read.ids !== dishIds || !libraryLoaded)));

  /** For finding recipes: waits until the whole Library is in. */
  const host = useCallback(async (): Promise<HostKitchen> => {
    const all = await whenLoaded();
    return { recipes: all, language, complete: isComplete() };
  }, [isComplete, language, whenLoaded]);

  return {
    store,
    event,
    loading: events == null && !failed,
    failed,
    retry,
    view,
    cards: known.cards,
    recipes,
    reading,
    recipesFailed: read.failed && (!everyDishKnown || !checked),
    retryRecipes: useCallback(() => {
      setRead({ ids: null, failed: false });
      setAttempt((n) => n + 1);
    }, []),
    host,
  };
}
