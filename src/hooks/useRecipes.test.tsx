/**
 * The Library opens on the phone's saved copy, then takes the server's (PIN-198).
 * React Native Testing Library v14: renderHook is async, always await it.
 */
import { notifyManager, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import { useEffect, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { libraryKey, queryClient, type LibraryData } from '@/lib/recipeCache';
import { recipeChangesFor } from '@/lib/recipeChanges';
import type { Recipe } from '@shared/types/recipe';

import { useRecipes } from './useRecipes';

const h = vi.hoisted(() => ({
  user: { id: 'user-1' } as { id: string } | null,
  loading: false,
  page: vi.fn(),
  all: vi.fn(),
  favorite: vi.fn(),
}));

vi.mock('@react-navigation/native', () => ({ useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: h.user, loading: h.loading, migrationStatus: 'done' }) }));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en' }) }));
vi.mock('@/lib/backfillRecipeThumbnails', () => ({ backfillRecipeThumbnails: async (rows: Recipe[]) => rows }));
vi.mock('@/lib/guestRecipes', () => ({ getGuestRecipes: async () => [], setGuestRecipeFavorite: vi.fn() }));
vi.mock('@shared/lib/supabase/recipeTranslations', () => ({ upsertRecipeTranslation: vi.fn() }));
vi.mock('@/lib/savedCopyFile', () => ({
  savedCopyFile: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));
vi.mock('@shared/lib/localizeRecipes', () => ({ localizeRecipes: async (rows: Recipe[]) => rows }));
vi.mock('@shared/lib/supabase/recipes', () => ({
  fetchRecipeById: vi.fn(),
  fetchRecipes: h.all,
  fetchRecipesPage: h.page,
  setRecipeFavorite: h.favorite,
  renameRecipe: vi.fn(),
  setRecipeTags: vi.fn(),
  deleteRecipe: vi.fn(),
  dismissRecipeNotes: vi.fn(),
}));

const recipe = (id: string): Recipe =>
  ({ id, title: id, servings: 1, ingredients: [], instructions: [], is_favorite: false }) as unknown as Recipe;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);
const keep = (recipes: Recipe[], total = recipes.length) =>
  queryClient.setQueryData<LibraryData>(libraryKey('user-1', 'en'), { recipes, total, wholeAt: Date.now() });
const titles = (recipes: Recipe[]) => recipes.map((row) => row.title);

// TanStack Query tells the screen about a change from a timer, which can fire after act() is done on a busy machine.
// Told at once, the screen is up to date when act() returns.
notifyManager.setScheduler((notify) => notify());

beforeEach(() => {
  vi.clearAllMocks();
  queryClient.clear();
  h.user = { id: 'user-1' };
  h.loading = false;
});

describe('useRecipes', () => {
  it('shows the saved copy at once, then what the server has', async () => {
    keep([recipe('old')]);
    h.page.mockResolvedValue({ recipes: [recipe('new'), recipe('old')], total: 2 });
    const { result } = await renderHook(() => useRecipes({ paged: true }), { wrapper });
    expect(result.current.loading).toBe(false);
    await vi.waitFor(() => expect(titles(result.current.recipes)).toEqual(['new', 'old']));
  });

  it('keeps the saved copy when there is no connection', async () => {
    keep([recipe('old')]);
    h.page.mockRejectedValue(new TypeError('Network request failed'));
    const { result } = await renderHook(() => useRecipes({ paged: true }), { wrapper });
    await vi.waitFor(() => expect(result.current.error).toBeTruthy());
    expect(titles(result.current.recipes)).toEqual(['old']);
    expect(result.current.loading).toBe(false);
  });

  it('says so when nothing could be read and nothing was kept', async () => {
    h.page.mockRejectedValue(new TypeError('Network request failed'));
    const { result } = await renderHook(() => useRecipes({ paged: true }), { wrapper });
    await vi.waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.recipes).toEqual([]);
    expect(result.current.loading).toBe(false);
  });

  it('reads every recipe for a caller that wants them all', async () => {
    h.page.mockResolvedValue({ recipes: [recipe('a')], total: 2 });
    h.all.mockResolvedValue([recipe('a'), recipe('b')]);
    const { result } = await renderHook(() => useRecipes(), { wrapper });
    await vi.waitFor(() => expect(titles(result.current.recipes)).toEqual(['a', 'b']));
    expect(result.current.loading).toBe(false);
  });

  it('shows a heart at once, through a visit that reads the old one, and puts it back when it could not be saved', async () => {
    keep([recipe('a')]);
    h.page.mockResolvedValue({ recipes: [recipe('a')], total: 1 });
    let fail: (err: Error) => void = () => undefined;
    h.favorite.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    const { result } = await renderHook(() => useRecipes({ paged: true }), { wrapper });
    let saving: Promise<void> = Promise.resolve();
    await act(async () => {
      saving = recipeChangesFor('user-1').toggleFavorite(result.current.recipes[0]);
    });
    expect(result.current.recipes[0].is_favorite).toBe(true);
    await act(async () => result.current.refresh());
    expect(result.current.recipes[0].is_favorite).toBe(true);
    await act(async () => {
      fail(new TypeError('Network request failed'));
      await expect(saving).rejects.toThrow();
    });
    expect(result.current.recipes[0].is_favorite).toBe(false);
  });

  it('waits while it is not known who is signed in', async () => {
    h.loading = true;
    const { result } = await renderHook(() => useRecipes({ paged: true }), { wrapper });
    expect(result.current.loading).toBe(true);
    expect(h.page).not.toHaveBeenCalled();
  });
});
