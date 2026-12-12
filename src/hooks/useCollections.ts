import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { getGuestCollections, setGuestCollections } from '@/lib/guestCollections';
import { createCollectionsStore } from '@shared/lib/collectionsStore';
import { perUser } from '@shared/lib/perUser';

const GUEST = 'guest';

/** One copy for every screen: an account's collections from the server, a guest's from this phone. */
const collectionsFor = perUser((userId) =>
  createCollectionsStore(userId === GUEST ? { device: { read: getGuestCollections, write: setGuestCollections } } : 'server'),
);

/**
 * The current person's collections. Every change shows at once and is put back if saving fails
 * (shared/lib/collectionsStore.ts, PIN-199); the promise then rejects, for the screen to say so. Check a name
 * (`isCollectionNameTaken`) before handing it over.
 */
export function useCollections() {
  const { user, migrationStatus } = useAuth();
  const store = collectionsFor(user?.id ?? GUEST);
  const collections = useSyncExternalStore(store.subscribe, store.get);
  const [error, setError] = useState<string | null>(null);
  const moving = Boolean(user) && migrationStatus === 'running';

  const refresh = useCallback(async () => {
    try {
      await store.refresh();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load collections.');
    }
  }, [store]);

  useFocusEffect(
    useCallback(() => {
      if (!moving) void refresh();
    }, [moving, refresh]),
  );

  useEffect(() => {
    if (user && (migrationStatus === 'done' || migrationStatus === 'error')) void refresh();
  }, [user, migrationStatus, refresh]);

  const collectionsForRecipe = useCallback(
    (recipeId: string) => collections.filter((c) => c.recipeIds.includes(recipeId)),
    [collections],
  );

  return {
    collections,
    loading: moving || (!store.isLoaded() && error === null),
    error,
    refresh,
    /** The collection is there when this returns; `saved` settles once it is saved. */
    createCollection: store.create,
    renameCollection: store.rename,
    deleteCollection: store.remove,
    setMembershipsForRecipe: store.setForRecipe,
    addRecipesToCollection: store.addRecipes,
    collectionsForRecipe,
  };
}
