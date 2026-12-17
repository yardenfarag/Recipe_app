/** The phone's saved copy of the Library (PIN-198): what is kept, what replaces it, and that sign-out removes it. */
import { persistQueryClientRestore, persistQueryClientSave } from '@tanstack/react-query-persist-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { applyQuickFilters } from '@shared/lib/recipeListQuery';
import type { Recipe } from '@shared/types/recipe';

import {
  forgetSavedRecipe,
  forgetSavedRecipes,
  hideRecipe,
  libraryKey,
  needsWholeRead,
  patchSavedRecipe,
  persistOptions,
  queryClient,
  readFirstPage,
  readRecipe,
  readWholeLibrary,
  rememberRecipe,
  rememberTranslation,
  savedRecipe,
  savedTranslation,
  showRecipeChange,
  withFreshPage,
  type LibraryData,
} from './recipeCache';

const h = vi.hoisted(() => ({
  file: null as string | null,
  byId: vi.fn(),
  all: vi.fn(),
  page: vi.fn(),
}));

vi.mock('@/lib/savedCopyFile', () => ({
  savedCopyFile: {
    getItem: async () => h.file,
    setItem: async (_key: string, value: string) => {
      h.file = value;
    },
    removeItem: async () => {
      h.file = null;
    },
  },
}));
vi.mock('@/lib/backfillRecipeThumbnails', () => ({ backfillRecipeThumbnails: async (rows: Recipe[]) => rows }));
vi.mock('@/lib/guestRecipes', () => ({ setGuestRecipeFavorite: vi.fn() }));
vi.mock('@shared/lib/localizeRecipes', () => ({ localizeRecipes: async (rows: Recipe[]) => rows }));
vi.mock('@shared/lib/supabase/recipes', () => ({
  fetchRecipeById: h.byId,
  fetchRecipes: h.all,
  fetchRecipesPage: h.page,
  setRecipeFavorite: vi.fn(),
}));

const ME = 'user-1';
const recipe = (id: string, more: Partial<Recipe> = {}): Recipe =>
  ({
    id,
    user_id: ME,
    title: `Recipe ${id}`,
    servings: 2,
    ingredients: [{ name: 'egg', quantity: 1, unit: '' }],
    instructions: [{ step: 1, text: 'Cook it.' }],
    is_favorite: false,
    ...more,
  }) as unknown as Recipe;
const ids = (data: LibraryData | undefined) => data?.recipes.map((row) => row.id);
const library = () => queryClient.getQueryData<LibraryData>(libraryKey(ME, 'en'));
const keep = (recipes: Recipe[], total = recipes.length, wholeAt: number | null = 1) =>
  queryClient.setQueryData<LibraryData>(libraryKey(ME, 'en'), { recipes, total, wholeAt });

beforeEach(async () => {
  vi.clearAllMocks();
  await forgetSavedRecipes();
});

describe('a fresh first page', () => {
  const at = { recipes: [recipe('b'), recipe('c'), recipe('d')], total: 3, wholeAt: 5 };

  it('goes in front of the kept rest', () => {
    const next = withFreshPage(at, [recipe('a'), recipe('b')], 4, 9);
    expect(ids(next)).toEqual(['a', 'b', 'c', 'd']);
    expect(next.wholeAt).toBe(5);
  });

  it('drops the rest when a recipe was deleted elsewhere', () => {
    const next = withFreshPage(at, [recipe('a'), recipe('b')], 3, 9);
    expect(ids(next)).toEqual(['a', 'b']);
    expect(needsWholeRead(next)).toBe(true);
  });

  it('drops the rest when nothing lines up any more', () => {
    expect(ids(withFreshPage(at, [recipe('x'), recipe('y')], 50, 9))).toEqual(['x', 'y']);
  });

  it('is the whole Library when it holds every recipe', () => {
    expect(withFreshPage(at, [recipe('a')], 1, 9)).toMatchObject({ total: 1, wholeAt: 9 });
  });
});

describe('changes on this phone', () => {
  it('win over a read that started before them', async () => {
    keep([recipe('a')]);
    let answer: (value: unknown) => void = () => undefined;
    h.page.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const reading = readFirstPage(ME, 'en');
    patchSavedRecipe(ME, 'a', { is_favorite: true });
    answer({ recipes: [recipe('a')], total: 1 });
    expect((await reading).recipes[0].is_favorite).toBe(true);
  });

  it('a deleted recipe stays deleted when an older read comes back', async () => {
    keep([recipe('a'), recipe('b')]);
    let answer: (value: unknown) => void = () => undefined;
    h.all.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const reading = readWholeLibrary(ME, 'en');
    forgetSavedRecipe(ME, 'a');
    answer([recipe('a'), recipe('b')]);
    await reading;
    expect(ids(library())).toEqual(['b']);
    expect(library()?.total).toBe(1);
  });

  it('a read that ends after sign-out leaves nothing behind', async () => {
    keep([recipe('a')]);
    let answer: (value: unknown) => void = () => undefined;
    h.all.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const reading = readWholeLibrary(ME, 'en');
    await forgetSavedRecipes();
    answer([recipe('a')]);
    await reading;
    expect(library()).toBeUndefined();
  });
});

describe('changes still being saved', () => {
  it('stay on top of every read until they are saved', async () => {
    keep([recipe('a')]);
    const change = showRecipeChange(ME, 'a', { is_favorite: true });
    h.page.mockResolvedValue({ recipes: [recipe('a')], total: 1 });
    h.byId.mockResolvedValue(recipe('a'));
    expect((await readFirstPage(ME, 'en')).recipes[0].is_favorite).toBe(true);
    expect((await readRecipe(ME, 'a'))?.is_favorite).toBe(true);
    change.saved();
    // From here the server's answer counts again: the heart may have been taken off elsewhere.
    expect((await readFirstPage(ME, 'en')).recipes[0].is_favorite).toBe(false);
    expect((await readRecipe(ME, 'a'))?.is_favorite).toBe(false);
  });

  it('win over a recipe that was read while they were being saved', async () => {
    keep([recipe('a')]);
    let answer: (value: unknown) => void = () => undefined;
    h.byId.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const reading = readRecipe(ME, 'a');
    showRecipeChange(ME, 'a', { title: 'My eggs' }).saved();
    answer(recipe('a'));
    expect((await reading)?.title).toBe('My eggs');
  });

  it('are not pushed out by many others', async () => {
    keep([recipe('a')]);
    showRecipeChange(ME, 'a', { is_favorite: true });
    for (let n = 0; n < 60; n += 1) patchSavedRecipe(ME, 'a', { cook_count: n });
    h.byId.mockResolvedValue(recipe('a'));
    expect((await readRecipe(ME, 'a'))?.is_favorite).toBe(true);
  });

  it('a recipe being deleted is in no list, and comes back in its place when that failed', async () => {
    keep([recipe('a'), recipe('b'), recipe('c')]);
    const removal = hideRecipe(ME, 'b');
    expect(ids(library())).toEqual(['a', 'c']);
    expect(savedRecipe(ME, 'b')).toBeNull();
    h.page.mockResolvedValue({ recipes: [recipe('a'), recipe('b'), recipe('c')], total: 3 });
    expect(ids(await readFirstPage(ME, 'en'))).toEqual(['a', 'c']);
    removal.putBack();
    expect(ids(library())).toEqual(['a', 'b', 'c']);
    expect(library()?.total).toBe(3);
    expect(ids(await readFirstPage(ME, 'en'))).toEqual(['a', 'b', 'c']);
  });
});

it('a delete that fails after signing out brings nothing back', async () => {
  rememberRecipe(ME, recipe('a'));
  const removal = hideRecipe(ME, 'a');
  await forgetSavedRecipes();
  removal.putBack();
  expect(savedRecipe(ME, 'a')).toBeNull();
});

describe('opening a recipe', () => {
  it('comes from the Library copy, as the plain row', () => {
    keep([recipe('a', { display_title: 'Eggs', translations: {} })]);
    const kept = savedRecipe(ME, 'a');
    expect(kept?.title).toBe('Recipe a');
    expect(kept).not.toHaveProperty('display_title');
    expect(savedRecipe('someone-else', 'a')).toBeNull();
  });

  it("is replaced by the server's answer", async () => {
    keep([recipe('a')]);
    h.byId.mockResolvedValue(recipe('a', { title: 'Better eggs' }));
    expect((await readRecipe(ME, 'a'))?.title).toBe('Better eggs');
    expect(savedRecipe(ME, 'a')?.title).toBe('Better eggs');
    expect(library()?.recipes[0].title).toBe('Better eggs');
  });

  it('keeps the copy when the read fails, and drops it when the recipe is gone', async () => {
    keep([recipe('a')]);
    h.byId.mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(readRecipe(ME, 'a')).rejects.toThrow();
    expect(savedRecipe(ME, 'a')).not.toBeNull();
    h.byId.mockResolvedValueOnce(null);
    expect(await readRecipe(ME, 'a')).toBeNull();
    expect(savedRecipe(ME, 'a')).toBeNull();
  });
});

describe('a kept translation', () => {
  const spanish = { title: 'Huevos', ingredients: [], instructions: [] };

  it('is given only for the text it was made from', () => {
    keep([recipe('a')]);
    rememberTranslation(ME, recipe('a'), 'es', spanish);
    expect(savedTranslation(ME, 'a', recipe('a'), 'es')).toEqual(spanish);
    expect(savedTranslation(ME, 'a', recipe('a', { title: 'Changed' }), 'es')).toBeNull();
  });

  it('goes when the recipe changes, and stays through a heart', () => {
    keep([recipe('a')]);
    rememberTranslation(ME, recipe('a'), 'es', spanish);
    patchSavedRecipe(ME, 'a', { is_favorite: true });
    rememberRecipe(ME, recipe('a', { is_favorite: true }));
    expect(savedTranslation(ME, 'a', recipe('a'), 'es')).toEqual(spanish);
    rememberRecipe(ME, recipe('a', { title: 'New name' }));
    expect(savedTranslation(ME, 'a', recipe('a', { title: 'New name' }), 'es')).toBeNull();
  });
});

describe('the file', () => {
  const options = { ...persistOptions, queryClient };
  const saveNow = async () => {
    await persistQueryClientSave(options);
    await vi.waitFor(() => expect(h.file).not.toBeNull(), { timeout: 4000 });
  };

  it('brings the Library and opened recipes back after the app restarts', async () => {
    keep([recipe('a')]);
    rememberRecipe(ME, recipe('new'));
    await saveNow();
    queryClient.clear();
    await persistQueryClientRestore(options);
    expect(ids(library())).toEqual(['a']);
    expect(savedRecipe(ME, 'new')?.title).toBe('Recipe new');
  });

  it('keeps what marks a recipe as your version, so the Library can be filtered by it offline (PIN-239)', async () => {
    keep([recipe('a'), recipe('b', { own_version: true }), recipe('c', { kitchen_adapted_summary: 'Dairy-free' })]);
    await saveNow();
    queryClient.clear();
    await persistQueryClientRestore(options);
    expect(applyQuickFilters(library()?.recipes ?? [], ['ownVersion']).map((row) => row.id)).toEqual(['b', 'c']);
  });

  it('keeps that a recipe is a treat for a pet, so it is never offered as dinner offline (PIN-243)', async () => {
    keep([recipe('a'), recipe('b', { treat_for: ['dog'] })]);
    rememberRecipe(ME, recipe('b', { treat_for: ['dog'] }));
    patchSavedRecipe(ME, 'b', { is_favorite: true });
    await saveNow();
    queryClient.clear();
    await persistQueryClientRestore(options);
    expect(library()?.recipes.map((row) => row.treat_for ?? null)).toEqual([null, ['dog']]);
    expect(savedRecipe(ME, 'b')?.treat_for).toEqual(['dog']);
  });

  it('is gone after signing out', async () => {
    keep([recipe('a')]);
    await saveNow();
    await forgetSavedRecipes();
    expect(h.file).toBeNull();
    expect(savedRecipe(ME, 'a')).toBeNull();
  });
});
