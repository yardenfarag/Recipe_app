"use client";

import { useEffect, useSyncExternalStore } from "react";

import { homeCounts } from "@shared/lib/homeCounts";

/** The numbers on the My Library / Hub switch. `recipes`: from the page that has loaded them; null while unknown. */
export function useHomeCounts(userId: string | undefined, recipes: number | null) {
  const current = useSyncExternalStore(homeCounts.subscribe, homeCounts.get, homeCounts.empty);
  useEffect(() => {
    if (!userId) return;
    if (recipes != null) homeCounts.tellRecipes(userId, recipes);
    void homeCounts.ask(userId);
  }, [userId, recipes]);
  return { recipes: recipes ?? (current.userId === userId ? current.recipes : null), hub: current.hub };
}
