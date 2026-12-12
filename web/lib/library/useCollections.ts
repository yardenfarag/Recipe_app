"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { createCollectionsStore } from "@shared/lib/collectionsStore";
import { perUser } from "@shared/lib/perUser";

import { useAuth } from "@/components/AuthProvider";

/** The signed-in person's collections, one copy for every screen. */
export const collectionsFor = perUser(() => createCollectionsStore("server"));
/** Stands in until the session is known. Never read or changed. */
const nobodys = createCollectionsStore("server");

/**
 * The signed-in person's collections, each with the ids of the recipes in it. Changes show at once and are put back
 * if saving fails (shared/lib/collectionsStore.ts, PIN-199); the promise then rejects, for the screen to say so. All
 * screens share one copy, kept while the app is open: coming back shows it while it refreshes.
 */
export function useCollections() {
  const { user } = useAuth();
  const userId = user?.id;
  const store = userId ? collectionsFor(userId) : nobodys;
  const collections = useSyncExternalStore(store.subscribe, store.get, store.get);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      await store.refresh();
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "load failed");
    }
  }, [store, userId]);

  useEffect(() => {
    // Loads from the network, so state is set after the response.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  return {
    collections,
    loading: !store.isLoaded() && error === null,
    error,
    refresh,
    createCollection: store.create,
    renameCollection: store.rename,
    deleteCollection: store.remove,
    setMembershipsForRecipe: store.setForRecipe,
    addRecipesToCollection: store.addRecipes,
  };
}
