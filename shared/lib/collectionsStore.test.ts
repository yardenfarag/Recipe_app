import { beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({
  fetchCollections: vi.fn(),
  createCollection: vi.fn(),
  renameCollection: vi.fn(),
  deleteCollection: vi.fn(),
  setRecipeCollectionMembership: vi.fn(),
  addRecipesToCollection: vi.fn(),
}));
vi.mock('./supabase/collections', () => server);

import type { RecipeCollection } from '../types/collection';
import { createCollectionsStore } from './collectionsStore';

const dinners: RecipeCollection = { id: 'c1', name: 'Dinners', recipeIds: ['r1'], created_at: 'x' };
const offline = new TypeError('Failed to fetch');

beforeEach(() => {
  for (const mock of Object.values(server)) mock.mockReset().mockResolvedValue(undefined);
  server.fetchCollections.mockResolvedValue([dinners]);
});

async function open() {
  const store = createCollectionsStore('server');
  await store.refresh();
  return store;
}

describe('createCollectionsStore', () => {
  it('a recipe can go into a collection that is still being made', async () => {
    const store = await open();
    let made!: () => void;
    server.createCollection.mockReturnValue(new Promise<void>((resolve) => (made = resolve)));
    const { collection, saved } = store.create(' Soups ');
    const put = store.setForRecipe('r1', [collection.id]);
    expect(store.get().map((c) => [c.name, c.recipeIds])).toEqual([
      ['Dinners', []],
      ['Soups', ['r1']],
    ]);
    await Promise.resolve();
    expect(server.setRecipeCollectionMembership).not.toHaveBeenCalled();
    made();
    await Promise.all([saved, put]);
    expect(server.createCollection).toHaveBeenCalledWith('Soups', collection.id);
    expect(server.setRecipeCollectionMembership).toHaveBeenCalledWith('r1', [collection.id]);
  });

  it('puts a rename, a delete and added recipes back when saving fails', async () => {
    const store = await open();
    for (const mock of [server.renameCollection, server.deleteCollection, server.addRecipesToCollection]) mock.mockRejectedValue(offline);
    const rename = store.rename('c1', 'Suppers');
    expect(store.get()[0].name).toBe('Suppers');
    await expect(rename).rejects.toBe(offline);
    const add = store.addRecipes('c1', ['r2', 'r3']);
    expect(store.get()[0].recipeIds).toEqual(['r1', 'r2', 'r3']);
    await expect(add).rejects.toBe(offline);
    const remove = store.remove('c1');
    expect(store.get()).toEqual([]);
    await expect(remove).rejects.toBe(offline);
    expect(store.get()).toEqual([dinners]);
  });

  it("keeps a guest's collections on the device", async () => {
    let kept: RecipeCollection[] = [];
    const store = createCollectionsStore({ device: { read: async () => kept, write: async (next) => void (kept = next) } });
    await store.refresh();
    await store.create('Soups').saved;
    expect(kept.map((c) => c.name)).toEqual(['Soups']);
    expect(server.createCollection).not.toHaveBeenCalled();
  });
});
