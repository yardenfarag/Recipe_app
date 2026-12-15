import { beforeEach, describe, expect, it, vi } from 'vitest';

import { HUB_FITS_A_DAY, HUB_FITS_AT_ONCE, hubFitsFor, saveAllFromHub, saveFromHub, setHubFitApp } from './hubFit';
import { EMPTY_KITCHEN_PROFILE, type KitchenProfile } from './kitchenProfile';
import { forgetPerUser } from './perUser';
import { claimHubCard, fetchSavedHubCards } from './supabase/cookingHub';
import { fetchCloudKitchenProfile } from './supabase/kitchen';
import { adaptToKitchen } from './supabase/kitchenAutoApply';
import { fetchRecipeById, saveAdaptedRecipe } from './supabase/recipes';
import { fetchRecipeTranslation } from './supabase/recipeTranslations';
import type { ExtractedRecipe, Recipe } from '../types/recipe';

vi.mock('./supabase/cookingHub', () => ({ claimHubCard: vi.fn(), fetchSavedHubCards: vi.fn() }));
vi.mock('./supabase/kitchen', () => ({ fetchCloudKitchenProfile: vi.fn() }));
vi.mock('./supabase/kitchenAutoApply', () => ({ adaptToKitchen: vi.fn() }));
vi.mock('./supabase/recipes', () => ({ fetchRecipeById: vi.fn(), saveAdaptedRecipe: vi.fn() }));
vi.mock('./supabase/recipeTranslations', () => ({ fetchRecipeTranslation: vi.fn() }));

const vegan: KitchenProfile = { ...EMPTY_KITCHEN_PROFILE, diets: ['vegan'], autoApplyOnExtract: true };
const adapt = vi.mocked(adaptToKitchen);
const saved = vi.fn<(userId: string, recipe: Recipe) => void>();
let kitchen: KitchenProfile | null;
let language: string;

const row = (id: string, more: Partial<Recipe> = {}): Recipe => ({
  id,
  title: `Pasta ${id}`,
  servings: 2,
  source_language: 'en',
  extraction_status: 'full',
  ingredients: [{ name: 'heavy cream', quantity: 1, unit: 'cup' }],
  instructions: [{ step: 1, text: 'Stir.' }],
  diets: ['vegetarian'],
  ...more,
});
const adapted = (recipe: ExtractedRecipe): ExtractedRecipe => ({ ...recipe, kitchen_adapted_summary: 'No cream.' });
const settle = async () => {
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
};
/** An answer to give later. */
function later<T>() {
  let give!: (value: T) => void;
  const promise = new Promise<T>((resolve) => (give = resolve));
  return { promise, give };
}

beforeEach(() => {
  vi.resetAllMocks();
  forgetPerUser();
  kitchen = vegan;
  language = 'en';
  setHubFitApp({ language: () => language, kitchen: () => kitchen, saved });
  vi.mocked(claimHubCard).mockImplementation(async (cardId) => `recipe-${cardId}`);
  vi.mocked(fetchSavedHubCards).mockResolvedValue({});
  vi.mocked(fetchRecipeById).mockImplementation(async (id) => row(id));
  vi.mocked(fetchRecipeTranslation).mockResolvedValue(null);
  adapt.mockImplementation(async (_kitchen, recipe) => ({ recipe: adapted(recipe), failed: false }));
  vi.mocked(saveAdaptedRecipe).mockImplementation(async (before, next) => ({ ...before, ...next, own_version: true }));
});

describe('saving from the Hub with "Make every recipe mine" on', () => {
  it('saves at once, then adapts the recipe, saves it and tells the app', async () => {
    const answer = later<{ recipe: ExtractedRecipe; failed: boolean }>();
    adapt.mockReturnValue(answer.promise);
    await expect(saveFromHub('me', 'a')).resolves.toBe('recipe-a');
    await settle();
    const fits = hubFitsFor('me');
    expect(fits.status('recipe-a')).toBe('working');
    expect(saved).not.toHaveBeenCalled();

    answer.give({ recipe: adapted(row('recipe-a')), failed: false });
    await settle();
    expect(saved).toHaveBeenCalledWith('me', expect.objectContaining({ id: 'recipe-a', kitchen_adapted_summary: 'No cream.' }));
    expect(fits.status('recipe-a')).toBe('done');
    fits.take('recipe-a');
    expect(fits.status('recipe-a')).toBeNull();
  });

  it('leaves a recipe that fits as posted, with no AI call', async () => {
    vi.mocked(fetchRecipeById).mockImplementation(async (id) => row(id, { diets: ['vegan'] }));
    const { fitting } = await saveAllFromHub('me', ['a']);
    await expect(fitting).resolves.toEqual([]);
    expect(adapt).not.toHaveBeenCalled();
    expect(hubFitsFor('me').status('recipe-a')).toBeNull();
  });

  it('never touches a recipe that was in the Library already', async () => {
    vi.mocked(fetchSavedHubCards).mockResolvedValue({ a: 'recipe-a' });
    const { fitting } = await saveAllFromHub('me', ['a', 'b']);
    await expect(fitting).resolves.toEqual(['recipe-b']);
    expect(adapt).toHaveBeenCalledTimes(1);
  });

  it('adapts the same recipe once', async () => {
    await saveFromHub('me', 'a');
    await settle();
    await saveFromHub('me', 'a');
    await settle();
    expect(adapt).toHaveBeenCalledTimes(1);
  });

  it('works on the words the cook reads, when the recipe is translated', async () => {
    language = 'he';
    const ingredients = [{ name: 'שמנת מתוקה', quantity: 1, unit: 'cup' }];
    vi.mocked(fetchRecipeTranslation).mockResolvedValue({
      title: 'פסטה',
      ingredients,
      instructions: [{ step: 1, text: 'לערבב.' }],
    });
    await saveFromHub('me', 'a');
    await settle();
    expect(adapt.mock.calls[0][1]).toMatchObject({ title: 'פסטה', source_language: 'he', ingredients: [{ name: 'שמנת מתוקה' }] });
  });
});

describe('with the setting off', () => {
  it('only saves, and asks for nothing else', async () => {
    kitchen = { ...vegan, autoApplyOnExtract: false };
    await expect(saveFromHub('me', 'a')).resolves.toBe('recipe-a');
    expect(fetchSavedHubCards).not.toHaveBeenCalled();
    expect(fetchCloudKitchenProfile).not.toHaveBeenCalled();
    expect(fetchRecipeById).not.toHaveBeenCalled();
  });

  it('reads the profile when the app has none yet', async () => {
    kitchen = null;
    vi.mocked(fetchCloudKitchenProfile).mockResolvedValue({ ...vegan, autoApplyOnExtract: false });
    await saveFromHub('me', 'a');
    await settle();
    expect(fetchCloudKitchenProfile).toHaveBeenCalledWith('me');
    expect(adapt).not.toHaveBeenCalled();
  });
});

describe('when something goes wrong', () => {
  it('saves as posted when it cannot learn what was there before', async () => {
    vi.mocked(fetchSavedHubCards).mockRejectedValue(new Error('offline'));
    await expect(saveFromHub('me', 'a')).resolves.toBe('recipe-a');
    await settle();
    expect(adapt).not.toHaveBeenCalled();
  });

  it('gives the error of the save itself', async () => {
    vi.mocked(claimHubCard).mockRejectedValue(new Error('limit'));
    await expect(saveFromHub('me', 'a')).rejects.toThrow('limit');
  });

  it.each([
    ['the rewrite failed', () => adapt.mockImplementation(async (_kitchen, recipe) => ({ recipe, failed: true }))],
    ['the connection went', () => adapt.mockRejectedValue(new Error('offline'))],
    ['the cook changed it meanwhile', () => vi.mocked(saveAdaptedRecipe).mockResolvedValue(null)],
  ])('leaves the recipe as posted when %s', async (_what, given) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    given();
    await saveFromHub('me', 'a');
    await settle();
    expect(saved).not.toHaveBeenCalled();
    expect(hubFitsFor('me').status('recipe-a')).toBeNull();
  });

  it('stops at sign-out', async () => {
    const answer = later<{ recipe: ExtractedRecipe; failed: boolean }>();
    adapt.mockReturnValue(answer.promise);
    await saveFromHub('me', 'a');
    await settle();
    forgetPerUser();
    answer.give({ recipe: adapted(row('recipe-a')), failed: false });
    await settle();
    expect(saveAdaptedRecipe).not.toHaveBeenCalled();
  });
});

describe('many at once', () => {
  it('works on a few at a time, in the order they were picked', async () => {
    const answers: (() => void)[] = [];
    adapt.mockImplementation((_kitchen, recipe) => new Promise((resolve) => answers.push(() => resolve({ recipe, failed: true }))));
    const cards = Array.from({ length: 5 }, (_, i) => String(i));
    const { fitting } = await saveAllFromHub('me', cards);
    await expect(fitting).resolves.toEqual(cards.map((id) => `recipe-${id}`));
    await settle();
    expect(adapt).toHaveBeenCalledTimes(HUB_FITS_AT_ONCE);
    for (let done = 1; done <= 5; done += 1) {
      answers[done - 1]();
      await settle();
      expect(adapt).toHaveBeenCalledTimes(Math.min(5, HUB_FITS_AT_ONCE + done));
    }
    expect(adapt.mock.calls.map(([, recipe]) => recipe.title)).toEqual(cards.map((id) => `Pasta recipe-${id}`));
  });

  it('stops at the day’s number, and when the server says it is enough', async () => {
    const cards = Array.from({ length: HUB_FITS_A_DAY + 3 }, (_, i) => String(i));
    await saveAllFromHub('me', cards);
    for (let i = 0; i < 40; i += 1) await settle();
    expect(adapt).toHaveBeenCalledTimes(HUB_FITS_A_DAY);
    expect(hubFitsFor('me').status(`recipe-${HUB_FITS_A_DAY + 1}`)).toBeNull();

    forgetPerUser();
    adapt.mockClear();
    adapt.mockImplementation(async (_kitchen, recipe) => ({ recipe, failed: true, code: 'daily_limit' }));
    await saveFromHub('me', 'x');
    await settle();
    await saveFromHub('me', 'y');
    await settle();
    expect(adapt).toHaveBeenCalledTimes(1);
  });
});

describe('what the cook does meanwhile', () => {
  it('waits while something is open over the recipe', async () => {
    const fits = hubFitsFor('me');
    const first = fits.hold('recipe-a');
    const second = fits.hold('recipe-a');
    await saveFromHub('me', 'a');
    await settle();
    expect(saveAdaptedRecipe).not.toHaveBeenCalled();
    first();
    first();
    await settle();
    expect(saveAdaptedRecipe).not.toHaveBeenCalled();
    second();
    await settle();
    expect(fits.status('recipe-a')).toBe('done');
  });

  it('shows what was left behind when something opened during the save', async () => {
    const fits = hubFitsFor('me');
    const landing = later<Recipe | null>();
    vi.mocked(saveAdaptedRecipe).mockReturnValue(landing.promise);
    await saveFromHub('me', 'a');
    await settle();
    const release = fits.hold('recipe-a');
    const after = adapted(row('recipe-a')) as Recipe;
    landing.give(after);
    await settle();
    expect(saved).not.toHaveBeenCalled();
    vi.mocked(fetchRecipeById).mockResolvedValue({ ...after, title: 'Mine' });
    release();
    await settle();
    expect(saved).toHaveBeenCalledWith('me', expect.objectContaining({ title: 'Mine' }));
  });

  it('gives way to a change of theirs', async () => {
    const answer = later<{ recipe: ExtractedRecipe; failed: boolean }>();
    adapt.mockReturnValue(answer.promise);
    await saveFromHub('me', 'a');
    await settle();
    await expect(hubFitsFor('me').stop('recipe-a')).resolves.toBe(false);
    expect(hubFitsFor('me').status('recipe-a')).toBeNull();
    answer.give({ recipe: adapted(row('recipe-a')), failed: false });
    await settle();
    expect(saveAdaptedRecipe).not.toHaveBeenCalled();
  });

  it('says so when the adapted one was already being saved', async () => {
    const landing = later<Recipe | null>();
    vi.mocked(saveAdaptedRecipe).mockReturnValue(landing.promise);
    await saveFromHub('me', 'a');
    await settle();
    const stopped = hubFitsFor('me').stop('recipe-a');
    landing.give(adapted(row('recipe-a')) as Recipe);
    await expect(stopped).resolves.toBe(true);
    await settle();
    expect(saved).not.toHaveBeenCalled();
  });
});
