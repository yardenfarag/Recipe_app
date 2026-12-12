import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Recipe } from '@shared/types/recipe';

import { getGuestRecipeById, isFirstGuestCookEver, replaceGuestRecipes, setGuestRecipeCooked } from './guestRecipes';

const store = vi.hoisted(() => new Map<string, string>());
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => store.get(key) ?? null,
    setItem: async (key: string, value: string) => void store.set(key, value),
    removeItem: async (key: string) => void store.delete(key),
  },
}));

const recipe = (id: string): Recipe => ({
  id,
  title: id,
  servings: 2,
  ingredients: [{ name: 'egg', quantity: 1, unit: '' }],
  instructions: [{ step: 1, text: 'Boil.' }],
  extraction_status: 'full',
});

/** New guests can't save recipes, but phones still hold some from before. */
describe("a guest's cooks (PIN-193)", () => {
  beforeEach(async () => {
    store.clear();
    await replaceGuestRecipes([recipe('guest-eggs'), recipe('guest-soup')]);
  });

  it('counts each cook, not a note or a second tap', async () => {
    await setGuestRecipeCooked('guest-eggs', { last_cooked_at: '2026-12-01T18:00:00.000Z' });
    await setGuestRecipeCooked('guest-eggs', { last_cooked_at: '2026-12-01T18:00:00.000Z', cook_note: 'softer' });
    expect((await getGuestRecipeById('guest-eggs'))?.cook_count).toBe(1);
    await setGuestRecipeCooked('guest-eggs', { last_cooked_at: '2026-12-05T18:00:00.000Z' });
    expect((await getGuestRecipeById('guest-eggs'))?.cook_count).toBe(2);
  });

  it('knows the first cook ever, whether or not it is saved yet', async () => {
    expect(await isFirstGuestCookEver('guest-eggs')).toBe(true);
    await setGuestRecipeCooked('guest-eggs', { last_cooked_at: '2026-12-01T18:00:00.000Z' });
    expect(await isFirstGuestCookEver('guest-eggs')).toBe(true);
    expect(await isFirstGuestCookEver('guest-soup')).toBe(false);
  });
});
