/**
 * One week of the meal plan as it changes on screen, the same in both apps (PIN-199). Every change shows at once and
 * is undone if saving fails: see optimisticStore.ts.
 */
import { hubAvoidOf } from '../hubAvoid';
import type { KitchenProfile } from '../kitchenProfile';
import { newId } from '../newId';
import { createOptimisticStore } from '../optimisticStore';
import { mayHaveSaved } from '../saveLimit';
import { fetchHubCards } from '../supabase/cookingHub';
import { fetchCloudKitchenProfile } from '../supabase/kitchen';
import { deleteMealPlanEntries, fetchMealPlan, updateMealPlanEntry } from '../supabase/mealPlan';
import type { MealPlanEntry, PlanMeal } from '../../types/mealPlan';
import type { Recipe } from '../../types/recipe';
import type { RecipeCard } from '../../types/recipeCard';
import type { PlanReason } from './fillWeek';
import { mealsToSave, pickMeals, savePicks, slotKey, type FillContext, type FillOutcome, type FillRequest, type PlanPicks, type SavedPicks } from './planner';
import { weekendFor } from './week';

/** Hub cards to choose from when filling: the best-fitting ones for the cook's diets and allergies. */
const HUB_POOL = 240;
/** A fill reads the Hub and saves the recipes it takes from it first, so it gets longer than other saves. */
const FILL_LIMIT_MS = 120_000;

type Entries = MealPlanEntry[];
/** Null until the week has been read. */
type Week = Entries | null;

export type EntryChange = { locked?: boolean; cookedAt?: string | null; servings?: number };

/** What the cook has, for filling. */
export type PlanKitchen = { recipes: Recipe[]; homeNames: string[]; language: string };

export type FillOptions = {
  /** Refill just this meal (a swap). */
  onlySlot?: { date: string; meal: PlanMeal };
  /** Recipes to leave out: a swap never gives the same one back. */
  exclude?: string[];
  /**
   * The kitchen profile the app already has. With it, a swap to one of the cook's own recipes shows at once. It is
   * only for the screen: the profile is read again before anything is saved, and the meal is picked again if it changed.
   */
  known?: KitchenProfile | null;
  /** The new meal is on screen (it may not be saved yet), with why it was picked. */
  onShown?: (reasons: Record<string, PlanReason>) => void;
  /** Holds back showing what was saved until it calls `show` (the phone's sheets have to close first). */
  showWhen?: (show: () => void) => void;
};

export type PlanStore = ReturnType<typeof createPlanStore>;

const withoutEntry = (entries: Entries, ids: Set<string>) =>
  entries.filter((entry) => !ids.has(entry.id) && !(entry.leftoverOf && ids.has(entry.leftoverOf)));

function withMeals(entries: Entries, meals: Entries, removed: string[]): Entries {
  const taken = new Set(meals.map((meal) => slotKey(meal.date, meal.meal)));
  const kept = withoutEntry(entries, new Set(removed)).filter((entry) => !taken.has(slotKey(entry.date, entry.meal)));
  return [...kept, ...meals].sort((a, b) => a.date.localeCompare(b.date));
}

const sameKitchen = (a: KitchenProfile, b: KitchenProfile) => {
  const rules = (kitchen: KitchenProfile) => JSON.stringify([kitchen.diets, kitchen.allergies, kitchen.otherAllergies, kitchen.dislikes]);
  return rules(a) === rules(b);
};

export function createPlanStore(userId: string, from: string, to: string) {
  const store = createOptimisticStore<Week>(null);
  let hubPool: { key: string; cards: RecipeCard[] } | null = null;
  /** A meal put in an empty slot gets its id from the server. Until then it has its own. */
  const realIds = new Map<string, string>();
  const real = (id: string) => realIds.get(id) ?? id;
  const is = (entry: MealPlanEntry, id: string) => entry.id === id || entry.id === real(id);

  const refresh = () => store.read(() => fetchMealPlan(from, to));
  /** After a save that may have half happened. Without a connection there is nothing to ask. */
  const checkAfter = (err: unknown) => {
    if (mayHaveSaved(err)) void refresh().catch(() => undefined);
  };

  async function change(apply: (entries: Entries) => Entries, save: () => Promise<void>, lane: string): Promise<void> {
    try {
      await store.change({ apply: (week) => week && apply(week), save, lane });
    } catch (err) {
      checkAfter(err);
      throw err;
    }
  }

  function contextFor(kitchen: KitchenProfile, { recipes, homeNames, language }: PlanKitchen, entries: Entries): FillContext {
    const avoid = { allergies: kitchen.allergies, otherAllergies: kitchen.otherAllergies, dislikes: kitchen.dislikes };
    const key = JSON.stringify([kitchen.diets, avoid]);
    return {
      userId,
      entries,
      recipes,
      avoid,
      diets: kitchen.diets,
      homeNames,
      weekend: weekendFor(language),
      language,
      defaultServings: kitchen.defaultServings ?? 2,
      hubCards: async () => {
        if (hubPool?.key !== key) {
          const { cards } = await fetchHubCards({
            diets: kitchen.diets,
            avoid: hubAvoidOf(avoid),
            sort: 'popular',
            limit: HUB_POOL,
            includeCount: false,
          });
          hubPool = { key, cards };
        }
        return hubPool.cards;
      },
    };
  }

  /** The picked meals as they will look, or null when one of them is a Hub recipe the Library doesn't have yet. */
  function preview(context: FillContext, picks: PlanPicks): Entries | null {
    const own = new Set(context.recipes.map((recipe) => recipe.id));
    if (picks.filled.length === 0 || picks.filled.some((meal) => !own.has(meal.candidateId) || meal.leftoverOf)) return null;
    return mealsToSave(picks.filled, (id) => id, context.defaultServings).map((meal) => ({
      id: picks.replace.find((entry) => entry.date === meal.date && entry.meal === meal.meal)?.id ?? newId(),
      date: meal.date,
      meal: meal.meal,
      recipeId: meal.recipeId,
      leftoverOf: null,
      servings: meal.servings,
      locked: false,
      cookedAt: null,
    }));
  }

  return {
    get: store.get,
    subscribe: store.subscribe,
    refresh,

    /** Locks a meal, or marks it cooked. */
    change(id: string, patch: EntryChange): Promise<void> {
      return change(
        (entries) => entries.map((entry) => (is(entry, id) ? { ...entry, ...patch } : entry)),
        () => updateMealPlanEntry(real(id), patch),
        id,
      );
    },

    /** Takes a meal out, with its leftovers. */
    remove(id: string): Promise<void> {
      return change((entries) => withoutEntry(entries, new Set([id, real(id)])), () => deleteMealPlanEntries([real(id)]), id);
    },

    /** Fills (or reshuffles) days and meals, and saves them. */
    async fill(
      request: FillRequest,
      kitchen: PlanKitchen,
      { onlySlot, exclude = [], known, onShown, showWhen }: FillOptions = {},
    ): Promise<FillOutcome> {
      const entries = store.get();
      if (!entries) return { filled: 0, empty: 0, reasons: {}, savedHubRecipes: false };
      const early = onlySlot && known ? contextFor(known, kitchen, entries) : null;
      // Can't pick yet (the Hub can't be reached): the save below decides, and says what went wrong.
      const guess = early ? await pickMeals(early, request, onlySlot, exclude).catch(() => null) : null;
      const shown = early && guess ? preview(early, guess) : null;

      const settle = (week: Week, { saved, removed }: SavedPicks): Week => week && withMeals(week, saved, removed);
      const saving = store.change<SavedPicks>({
        apply: (week) => (shown && guess && week ? withMeals(week, shown, guess.replace.map((entry) => entry.id)) : week),
        save: async () => {
          // The kitchen profile as saved now. If it can't be read, the fill fails: never plan without the allergies.
          const fresh = await fetchCloudKitchenProfile(userId);
          const now = contextFor(fresh, kitchen, entries);
          const picks = guess && known && sameKitchen(known, fresh) ? guess : await pickMeals(now, request, onlySlot, exclude);
          const outcome = await savePicks(now, { ...picks, replace: picks.replace.map((entry) => ({ ...entry, id: real(entry.id) })) });
          for (const meal of shown ?? []) {
            const row = outcome.saved.find((entry) => entry.date === meal.date && entry.meal === meal.meal);
            if (row) realIds.set(meal.id, row.id);
          }
          return outcome;
        },
        // Onto the week without the guess: what was saved may be another meal, or none.
        settle: showWhen ? undefined : (_guessed, outcome, week) => settle(week, outcome),
        limitMs: FILL_LIMIT_MS,
      });
      if (shown && guess) onShown?.(Object.fromEntries(guess.filled.map((meal) => [slotKey(meal.date, meal.meal), meal.reason])));
      try {
        const outcome = await saving;
        // The week as it is now, with what changed on another device meanwhile.
        const show = () => {
          if (showWhen) void store.change({ apply: (week) => settle(week, outcome), save: () => Promise.resolve() });
          void refresh().catch(() => undefined);
        };
        if (showWhen) showWhen(show);
        else show();
        return outcome;
      } catch (err) {
        checkAfter(err);
        throw err;
      }
    },
  };
}
