"use client";

import { useEffect, useMemo, useState } from "react";

import { perUser } from "@shared/lib/perUser";
import { recipeNames, type ListRecipe, type RecipeNames } from "@shared/lib/shopping/recipeNames";
import { fetchListRecipes } from "@shared/lib/supabase/shoppingNames";
import type { ShoppingListItem } from "@shared/types/shoppingList";

/** Longer than this and the list shows with the names it was saved under. */
const WAIT_MS = 2000;

/** The recipes read so far, so the list opens in the right language the next time at once. */
const knownFor = perUser(() => new Map<string, ListRecipe>());

/**
 * What the recipes on the list call their ingredients, in the app's language too (ADR 057). Read once for each recipe
 * while the list is open. `ready` is false for a moment at most, when the list opens, so that names don't change under
 * the reader's finger. After that the list stays on screen. `loaded`: whether `items` have been read.
 */
export function useListNames(userId: string | undefined, items: ShoppingListItem[], loaded: boolean, language: string): { names: RecipeNames; ready: boolean } {
  const known = knownFor(userId ?? "");
  const [recipes, setRecipes] = useState<ListRecipe[]>(() => [...known.values()]);
  /** Recipes asked for and answered, also the ones that are someone else's. */
  const [answered, setAnswered] = useState<ReadonlySet<string>>(() => new Set());
  const wanted = useMemo(() => [...new Set(items.flatMap((item) => item.sourceRecipeIds ?? []))].sort().join(","), [items]);

  useEffect(() => {
    const missing = wanted.split(",").filter((id) => id && !answered.has(id));
    if (!userId || missing.length === 0) return;
    let current = true;
    const done = () => {
      if (!current) return;
      current = false;
      setRecipes([...known.values()]);
      setAnswered((before) => new Set([...before, ...missing]));
    };
    const timer = setTimeout(done, WAIT_MS);
    fetchListRecipes(missing)
      .then((found) => {
        for (const recipe of found) known.set(recipe.id, recipe);
        // Later than the wait: shown as soon as it is there all the same.
        if (!current) setRecipes([...known.values()]);
      })
      .catch(() => undefined)
      .finally(done);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [answered, known, userId, wanted]);

  const names = useMemo(() => recipeNames(recipes, language), [recipes, language]);
  const [ready, setReady] = useState(false);
  if (loaded && !ready && wanted.split(",").every((id) => !id || answered.has(id) || names.titleOf(id) !== null)) setReady(true);
  return { names, ready };
}
