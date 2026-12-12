/**
 * Collections as they change on screen, the same in both apps (PIN-199). Every change shows at once and is undone if
 * saving fails: see optimisticStore.ts. Changes are saved strictly in order: a recipe can be put in a collection that
 * is still being made.
 */
import { isNetworkError } from './networkError';
import { newId } from './newId';
import { createOptimisticStore } from './optimisticStore';
import {
  addRecipesToCollection,
  createCollection,
  deleteCollection,
  fetchCollections,
  renameCollection,
  setRecipeCollectionMembership,
} from './supabase/collections';
import type { RecipeCollection } from '../types/collection';

/** Where collections are kept: an account's on the server, a guest's on the phone. */
export type CollectionsPlace =
  | 'server'
  | { device: { read: () => Promise<RecipeCollection[]>; write: (collections: RecipeCollection[]) => Promise<void> } };

type Collections = RecipeCollection[];

export type CollectionsStore = ReturnType<typeof createCollectionsStore>;

export function createCollectionsStore(place: CollectionsPlace) {
  const store = createOptimisticStore<Collections>([]);
  const device = place === 'server' ? null : place.device;
  let loaded = false;

  async function refresh(): Promise<void> {
    await store.read(async () => {
      const collections = await (device ? device.read() : fetchCollections());
      loaded = true;
      return collections;
    });
  }

  async function change(apply: (collections: Collections) => Collections, onServer: () => Promise<unknown>): Promise<void> {
    if (device) {
      await store.change({ apply, save: async () => device.write(apply(await device.read())) });
      return;
    }
    try {
      await store.change({ apply, save: onServer });
    } catch (err) {
      // It may have half happened. Without a connection there is nothing to ask.
      if (!isNetworkError(err)) void refresh().catch(() => undefined);
      throw err;
    }
  }

  const only = (id: string, edit: (collection: RecipeCollection) => RecipeCollection) => (collections: Collections) =>
    collections.map((collection) => (collection.id === id ? edit(collection) : collection));

  return {
    get: store.get,
    subscribe: store.subscribe,
    /** Whether they have been read: before that, none means nothing. */
    isLoaded: () => loaded,
    refresh,

    /** Makes a collection. It is there when this returns; `saved` settles with the server. */
    create(name: string): { collection: RecipeCollection; saved: Promise<void> } {
      const collection: RecipeCollection = { id: newId(), name: name.trim(), recipeIds: [], created_at: new Date().toISOString() };
      const saved = change(
        (collections) => (collections.some((other) => other.id === collection.id) ? collections : [...collections, collection]),
        () => createCollection(collection.name, collection.id),
      );
      return { collection, saved };
    },

    rename(id: string, name: string): Promise<void> {
      const trimmed = name.trim();
      return change(only(id, (collection) => ({ ...collection, name: trimmed })), () => renameCollection(id, trimmed));
    },

    remove(id: string): Promise<void> {
      return change((collections) => collections.filter((collection) => collection.id !== id), () => deleteCollection(id));
    },

    /** Puts a recipe in exactly these collections. */
    setForRecipe(recipeId: string, collectionIds: string[]): Promise<void> {
      const wanted = new Set(collectionIds);
      return change(
        (collections) =>
          collections.map((collection) => {
            const without = collection.recipeIds.filter((id) => id !== recipeId);
            return { ...collection, recipeIds: wanted.has(collection.id) ? [...without, recipeId] : without };
          }),
        // Without one that couldn't be made meanwhile.
        () => setRecipeCollectionMembership(recipeId, collectionIds.filter((id) => store.get().some((collection) => collection.id === id))),
      );
    },

    /** Puts several recipes in one collection, all of them or none. */
    addRecipes(id: string, recipeIds: string[]): Promise<void> {
      return change(
        only(id, (collection) => ({
          ...collection,
          recipeIds: [...collection.recipeIds.filter((recipeId) => !recipeIds.includes(recipeId)), ...recipeIds],
        })),
        () => addRecipesToCollection(id, recipeIds),
      );
    },
  };
}
