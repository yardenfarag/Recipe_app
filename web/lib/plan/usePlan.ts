"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import type { KitchenProfile } from "@shared/lib/kitchenProfile";
import type { LibraryOnlyStatus, PlanReason } from "@shared/lib/mealPlan/fillWeek";
import { onPlanChanged } from "@shared/lib/mealPlan/planChanged";
import { libraryStatusFor, type FillOutcome, type FillRequest } from "@shared/lib/mealPlan/planner";
import { createPlanStore, type EntryChange, type FillOptions, type PlanStore } from "@shared/lib/mealPlan/planStore";
import { cleanMealPlanPrefs, mealsOfDay, type PlanWeek } from "@shared/lib/mealPlan/week";
import { perUser } from "@shared/lib/perUser";
import { fetchCloudKitchenProfile } from "@shared/lib/supabase/kitchen";
import { fetchMealPlanPrefs, saveMealPlanPrefs } from "@shared/lib/supabase/mealPlan";
import type { MealPlanEntry, MealPlanPrefs, PlanMeal } from "@shared/types/mealPlan";
import type { Recipe } from "@shared/types/recipe";

import { useAuth } from "@/components/AuthProvider";
import { useLanguage } from "@/components/LanguageProvider";
import { useRecipes } from "@/lib/library/useRecipes";
import { usePantryStaples } from "@/lib/list/usePantryStaples";

export type { FillOutcome, FillRequest };

/** The weeks of the signed-in person's plan opened so far, by their first day. */
const weeksFor = perUser(() => new Map<string, PlanStore>());

function planStoreFor(userId: string, first: string, last: string): PlanStore {
  const weeks = weeksFor(userId);
  const store = weeks.get(first) ?? createPlanStore(userId, first, last);
  weeks.set(first, store);
  return store;
}
const noWeek = () => null;
const never = () => () => undefined;

/**
 * One week of the signed-in cook's plan, and everything filling it needs: their recipes, their kitchen profile
 * (diets, allergies, servings), what is at home, and Hub cards when the Library is short. Filling runs in the
 * browser (shared/lib/mealPlan/fillWeek) and only the result is saved. Hub recipes are saved to the Library first.
 * Changes show at once and are put back if saving fails (shared/lib/mealPlan/planStore.ts, PIN-199); the promise
 * then rejects, for the page to say so.
 */
export function usePlan(week: PlanWeek) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { language } = useLanguage();
  const { recipes, loading: recipesLoading, hasMore, error: recipesError, ensureAllLoaded, refresh: refreshRecipes } = useRecipes(40);
  const { staples } = usePantryStaples();
  const [profile, setProfile] = useState<KitchenProfile | null>(null);
  const [prefs, setPrefs] = useState<MealPlanPrefs>(() => cleanMealPlanPrefs(null));
  /** Reasons from the last fill, by meal, for this visit only (they aren't saved). */
  const [reasons, setReasons] = useState<Record<string, PlanReason>>({});
  const first = week.days[0];
  const last = week.days[6];
  const store = useMemo(() => (userId ? planStoreFor(userId, first, last) : null), [first, last, userId]);
  const entries = useSyncExternalStore(store?.subscribe ?? never, store?.get ?? noWeek, noWeek);
  /** The week that couldn't be read. One that is on screen already stays there. */
  const [failedStore, setFailedStore] = useState<PlanStore | null>(null);
  const failed = entries == null && store != null && failedStore === store;

  // Filling needs the whole Library, not the first page.
  useEffect(() => {
    if (hasMore) void ensureAllLoaded();
  }, [ensureAllLoaded, hasMore]);

  // A fill waits for the whole Library (a failed page counts as done: plan with what came), then reads the latest.
  const libraryLoaded = !recipesLoading && (!hasMore || recipesError != null);
  const libraryRef = useRef<Recipe[]>(recipes);
  const loadedRef = useRef(libraryLoaded);
  const waiting = useRef<(() => void)[]>([]);
  useEffect(() => {
    libraryRef.current = recipes;
    loadedRef.current = libraryLoaded;
    if (!libraryLoaded) return;
    const ready = waiting.current;
    waiting.current = [];
    for (const resolve of ready) resolve();
  }, [libraryLoaded, recipes]);
  const whenLibraryLoaded = useCallback(
    () => new Promise<void>((resolve) => (loadedRef.current ? resolve() : waiting.current.push(resolve))),
    [],
  );

  const load = useCallback(async () => {
    if (!store) return;
    setFailedStore(null);
    await store.refresh().catch(() => setFailedStore(store));
  }, [store]);

  useEffect(() => {
    // Reading the week when it opens, or when the cook moves to another week, is what this effect is for.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    return onPlanChanged(() => void load());
  }, [load]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void Promise.all([fetchCloudKitchenProfile(userId).catch(() => null), fetchMealPlanPrefs(userId).catch(() => null)]).then(
      ([kitchen, saved]) => {
        if (cancelled) return;
        if (kitchen) setProfile(kitchen);
        if (saved) setPrefs(saved);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const recipesById = useMemo(() => new Map(recipes.map((recipe) => [recipe.id, recipe])), [recipes]);
  const homeNames = useMemo(() => staples ?? [], [staples]);
  const avoid = useMemo(
    () => ({ allergies: profile?.allergies ?? [], otherAllergies: profile?.otherAllergies ?? [], dislikes: profile?.dislikes ?? [] }),
    [profile],
  );
  const diets = useMemo(() => profile?.diets ?? [], [profile]);
  const libraryStatus = useCallback(
    (meals: PlanMeal[]): LibraryOnlyStatus => libraryStatusFor(recipes, avoid, diets, meals),
    [avoid, diets, recipes],
  );

  const savePrefs = useCallback(
    async (next: MealPlanPrefs) => {
      setPrefs(next);
      if (userId) await saveMealPlanPrefs(userId, next).catch(() => undefined);
    },
    [userId],
  );

  /** Fills (or reshuffles) the chosen days and meals and saves the result. */
  const fill = useCallback(
    async (request: FillRequest, options: FillOptions = {}): Promise<FillOutcome> => {
      if (!store) return { filled: 0, empty: 0, reasons: {}, savedHubRecipes: false };
      // The whole Library first: planning from a part of it would bring in Hub recipes the cook already has.
      await whenLibraryLoaded();
      let before: Record<string, PlanReason> | null = null;
      const explain = (next: Record<string, PlanReason>) =>
        setReasons((previous) => {
          before = previous;
          return { ...previous, ...next };
        });
      const outcome = await store
        .fill(
          request,
          { recipes: libraryRef.current, homeNames, language },
          {
            ...options,
            known: profile,
            onShown: (next) => {
              explain(next);
              options.onShown?.(next);
            },
          },
        )
        .catch((caught: unknown) => {
          if (before) setReasons(before);
          throw caught;
        });
      explain(outcome.reasons);
      if (outcome.savedHubRecipes) void refreshRecipes();
      return outcome;
    },
    [homeNames, language, profile, refreshRecipes, store, whenLibraryLoaded],
  );

  /** Another recipe for one meal. Its leftovers go with it. `onShown`: it is on screen, though maybe not saved yet. */
  const shuffle = useCallback(
    (entry: MealPlanEntry, onShown?: () => void) =>
      fill(
        {
          days: [entry.date],
          meals: [entry.meal],
          mode: "reshuffle",
          useHub: prefs.useHub,
          leftovers: false,
          adjust: {},
        },
        // Another recipe: never the one being replaced.
        { onlySlot: { date: entry.date, meal: entry.meal }, exclude: [entry.recipeId], onShown },
      ),
    [fill, prefs.useHub],
  );

  const change = useCallback(async (entry: MealPlanEntry, patch: EntryChange) => store?.change(entry.id, patch), [store]);
  const remove = useCallback(async (entry: MealPlanEntry) => store?.remove(entry.id), [store]);

  const recipeFor = useCallback((entry: MealPlanEntry): Recipe | null => recipesById.get(entry.recipeId) ?? null, [recipesById]);

  return {
    entries,
    loading: entries == null && !failed,
    failed,
    reload: load,
    recipesLoading,
    recipeFor,
    recipes,
    profile,
    homeNames,
    prefs,
    savePrefs,
    reasons,
    libraryStatus,
    fill,
    shuffle,
    change,
    remove,
    mealsOfDay: (p: MealPlanPrefs = prefs) => mealsOfDay(p.meals, p.snacksPerDay),
  };
}
