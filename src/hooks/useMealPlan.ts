import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import type { LibraryOnlyStatus, PlanReason } from '@shared/lib/mealPlan/fillWeek';
import { onPlanChanged } from '@shared/lib/mealPlan/planChanged';
import { libraryStatusFor, type FillOutcome, type FillRequest } from '@shared/lib/mealPlan/planner';
import { createPlanStore, type EntryChange, type FillOptions, type PlanStore } from '@shared/lib/mealPlan/planStore';
import { cleanMealPlanPrefs, mealsOfDay, type PlanWeek } from '@shared/lib/mealPlan/week';
import { pantryHomeNames } from '@shared/lib/pantry';
import { perUser } from '@shared/lib/perUser';
import { fetchMealPlanPrefs, saveMealPlanPrefs } from '@shared/lib/supabase/mealPlan';
import type { MealPlanEntry, MealPlanPrefs, PlanMeal } from '@shared/types/mealPlan';
import type { Recipe } from '@shared/types/recipe';

import { useAuth } from '@/hooks/useAuth';
import { useKitchenProfile } from '@/hooks/useKitchenProfile';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { usePantry } from '@/hooks/usePantry';
import { useRecipes } from '@/hooks/useRecipes';
import { useStaples } from '@/hooks/useStaples';
import { EMPTY_KITCHEN_PROFILE } from '@/lib/kitchenProfile';
import { scheduleMealReminders } from '@/lib/mealPlanReminders';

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
 * One week of the signed-in cook's meal plan (PIN-77), and filling it: the same shared planner as the web
 * (shared/lib/mealPlan/planner), fed with the cook's recipes, kitchen profile and what is at home. Changes show at
 * once and are put back if saving fails (shared/lib/mealPlan/planStore.ts, PIN-199); the promise then rejects, for the
 * screen to say so. After every change the phone's reminders for the coming days are scheduled again.
 */
export function useMealPlan(week: PlanWeek) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { language } = useLanguagePreference();
  const { recipes, loading: recipesLoading, hasMore, error: recipesError, ensureAllLoaded, refresh: refreshRecipes } = useRecipes({ paged: true });
  const { profile, loading: profileLoading, reload: reloadProfile } = useKitchenProfile();
  // This screen stays open behind Settings: allergies changed there count from the next swap on.
  const visited = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (visited.current) void reloadProfile();
      visited.current = true;
    }, [reloadProfile]),
  );
  const { staples } = useStaples();
  const { items: pantryItems } = usePantry();
  const [prefs, setPrefs] = useState<MealPlanPrefs>(() => cleanMealPlanPrefs(null));
  const [reasons, setReasons] = useState<Record<string, PlanReason>>({});
  const first = week.days[0];
  const last = week.days[6];
  const store = useMemo(() => (userId ? planStoreFor(userId, first, last) : null), [first, last, userId]);
  const entries = useSyncExternalStore(store?.subscribe ?? never, store?.get ?? noWeek);
  /** The week that couldn't be read. One that is on screen already stays there. */
  const [failedStore, setFailedStore] = useState<PlanStore | null>(null);
  const failed = entries == null && store != null && failedStore === store;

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

  /** False when the week couldn't be read. What was on screen is still there then. */
  const load = useCallback(async (): Promise<boolean> => {
    if (!store) return true;
    setFailedStore(null);
    try {
      await store.refresh();
      return true;
    } catch {
      setFailedStore(store);
      return false;
    }
  }, [store]);

  useEffect(() => {
    void load();
    return onPlanChanged(() => void load());
  }, [load]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void fetchMealPlanPrefs(userId)
      .then((saved) => {
        if (active) setPrefs(saved);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [userId]);

  const recipesById = useMemo(() => new Map(recipes.map((recipe) => [recipe.id, recipe])), [recipes]);
  const homeNames = useMemo(() => pantryHomeNames(pantryItems ?? [], staples ?? []), [pantryItems, staples]);
  const avoid = useMemo(
    () => ({ allergies: profile.allergies, otherAllergies: profile.otherAllergies, dislikes: profile.dislikes }),
    [profile],
  );
  const diets = profile.diets;

  // The phone's reminders for today and tomorrow, scheduled again whenever the plan changes.
  useEffect(() => {
    if (entries && userId) void scheduleMealReminders(userId, t, pantryItems ?? [], language);
  }, [entries, language, pantryItems, t, userId]);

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

  // Null while it isn't known (or couldn't be read): a swap then waits for the saved one.
  const known = profileLoading || profile === EMPTY_KITCHEN_PROFILE ? null : profile;

  /**
   * Fills (or reshuffles) the chosen days and meals and saves the result. With `showWhen`, the week on screen catches
   * up when it says so: the "Plan my week" sheet holds it until the sheet has gone (iOS stall, PIN-207).
   */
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
            known,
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
      const finish = () => {
        explain(outcome.reasons);
        if (outcome.savedHubRecipes) void refreshRecipes();
      };
      if (options.showWhen) options.showWhen(finish);
      else finish();
      return outcome;
    },
    [homeNames, known, language, refreshRecipes, store, whenLibraryLoaded],
  );

  /** Another recipe for one meal. Its leftovers go with it. `onShown`: it is on screen, though maybe not saved yet. */
  const shuffle = useCallback(
    (entry: MealPlanEntry, onShown?: () => void) =>
      fill(
        { days: [entry.date], meals: [entry.meal], mode: 'reshuffle', useHub: prefs.useHub, leftovers: false, adjust: {} },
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
