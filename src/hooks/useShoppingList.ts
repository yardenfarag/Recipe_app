import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { useHouseholdChange } from '@/hooks/useHousehold';
import { getGuestShoppingList, setGuestShoppingList } from '@/lib/guestShoppingList';
import { perUser } from '@shared/lib/perUser';
import { createShoppingListStore } from '@shared/lib/shoppingListStore';
import type { ShoppingListIncomingItem } from '@shared/types/shoppingList';

const GUEST = 'guest';

/** One list for every screen: the household's from the server, a guest's from this phone. */
const listFor = perUser((userId) =>
  createShoppingListStore(
    userId === GUEST ? { device: { read: getGuestShoppingList, write: setGuestShoppingList } } : { userId },
  ),
);

type RecipeIngredient = { name: string; quantity: number; unit: string };

function linesOf(ingredients: RecipeIngredient[], recipeId?: string): ShoppingListIncomingItem[] {
  return ingredients.map((ing) => ({
    name: ing.name,
    quantity: Number.isFinite(ing.quantity) && ing.quantity > 0 ? ing.quantity : null,
    unit: ing.unit?.trim() ? ing.unit : null,
    sourceRecipeId: recipeId,
  }));
}

/**
 * The shopping list of a guest (on this phone) or a signed-in person (their household's, docs/adr/034-households.md).
 * Every change shows at once and is put back if saving fails (shared/lib/shoppingListStore.ts, PIN-199); the promise
 * then rejects, for the screen to say so. Adds always append (duplicates allowed); combining is opt-in. Read again
 * when the screen comes to the front and when someone else in the household changes the list.
 */
export function useShoppingList() {
  const { user, migrationStatus } = useAuth();
  const list = listFor(user?.id ?? GUEST);
  const items = useSyncExternalStore(list.subscribe, list.get);
  const [error, setError] = useState<string | null>(null);
  // A guest's list is on its way to the account.
  const moving = Boolean(user) && migrationStatus === 'running';

  const refresh = useCallback(async () => {
    try {
      await list.refresh();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your shopping list.');
    }
  }, [list]);

  useFocusEffect(
    useCallback(() => {
      if (!moving) void refresh();
    }, [moving, refresh]),
  );

  // Once the guest's list has arrived, also on a screen that isn't in front.
  useEffect(() => {
    if (user && (migrationStatus === 'done' || migrationStatus === 'error')) void refresh();
  }, [user, migrationStatus, refresh]);

  useHouseholdChange('list', () => {
    if (user) void refresh();
  });

  return {
    items,
    loading: moving || (!list.isLoaded() && error === null),
    error,
    refresh,
    /** Adds one line. It is on the list when this returns; `saved` settles once it is saved. */
    addManual: (name: string, quantity: number | null, unit: string | null) => list.add([{ name, quantity, unit }]),
    addFromRecipe: (ingredients: RecipeIngredient[], recipeId?: string) => list.add(linesOf(ingredients, recipeId)),
    /** Several recipes: lines with the same name and unit are stacked onto the list's (unlike addFromRecipe). */
    addFromRecipes: (recipes: { id: string; ingredients: RecipeIngredient[] }[]) =>
      list.merge(recipes.flatMap((recipe) => linesOf(recipe.ingredients, recipe.id))),
    /** Lines worked out already (an event's list), stacked the same way. */
    addLines: (lines: ShoppingListIncomingItem[]) => list.merge(lines),
    combineDuplicates: list.combineDuplicates,
    toggleChecked: list.toggleChecked,
    updateItem: list.updateItem,
    removeItem: list.removeItem,
    restoreItem: list.restoreItem,
    clearChecked: list.clearChecked,
    clearAll: list.clearAll,
  };
}
