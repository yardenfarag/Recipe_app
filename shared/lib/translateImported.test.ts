import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ExtractedRecipe, RecipeTranslationContent } from '../types/recipe';

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), upsert: vi.fn(), translate: vi.fn() }));
vi.mock('./supabase/recipeTranslations', () => ({ fetchRecipeTranslation: mocks.fetch, upsertRecipeTranslation: mocks.upsert }));
vi.mock('./supabase/translateRecipe', () => ({ translateRecipe: mocks.translate }));

import { translateImported } from './translateImported';

const recipe = {
  title: 'Lentil soup',
  source_language: 'en',
  ingredients: [{ name: 'red lentils', quantity: 1, unit: 'cup' }],
  instructions: [{ step: 1, text: 'Simmer the lentils until they are soft.' }],
  extraction_status: 'full',
} as ExtractedRecipe;

const hebrew: RecipeTranslationContent = {
  title: 'מרק עדשים',
  ingredients: [{ name: 'עדשים כתומות', quantity: 1, unit: 'כוס' }],
  instructions: [{ step: 1, text: 'מבשלים את העדשים עד שהן רכות.' }],
};
const made = { status: 'ok', language: 'he', translation_version: 2, recipe: hebrew } as const;

beforeEach(() => {
  mocks.fetch.mockReset().mockResolvedValue(null);
  mocks.upsert.mockReset().mockResolvedValue(undefined);
  mocks.translate.mockReset().mockResolvedValue({ status: 'ok', translation_version: 2, recipe: hebrew });
});

describe('the recipe in the app’s language before it opens (PIN-252)', () => {
  it('has nothing to do for a recipe in the app’s language, or an app language Pinch doesn’t translate into', async () => {
    expect(await translateImported({ recipe, language: 'en', recipeId: 'r1', made })).toEqual({ status: 'source' });
    expect(await translateImported({ recipe, language: 'xx', recipeId: 'r1' })).toEqual({ status: 'source' });
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.translate).not.toHaveBeenCalled();
  });

  it('uses the translation the saved copy already has: the import kept it, or the Hub handed its own over', async () => {
    mocks.fetch.mockResolvedValue(hebrew);
    const onTranslating = vi.fn();
    expect(await translateImported({ recipe, language: 'he', recipeId: 'r1', made, onTranslating })).toEqual({
      status: 'ok',
      language: 'he',
      content: hebrew,
    });
    expect(mocks.fetch).toHaveBeenCalledWith('r1', 'he');
    expect([mocks.translate.mock.calls, mocks.upsert.mock.calls, onTranslating.mock.calls]).toEqual([[], [], []]);
  });

  it('stores the import’s translation when the saved copy didn’t get it, without translating again', async () => {
    const result = await translateImported({ recipe, language: 'he', recipeId: 'r1', made });
    expect(result).toMatchObject({ status: 'ok', language: 'he', content: { title: 'מרק עדשים', translation_version: 2 } });
    expect(mocks.upsert).toHaveBeenCalledWith('r1', 'he', expect.objectContaining({ title: 'מרק עדשים' }));
    expect(mocks.translate).not.toHaveBeenCalled();
  });

  it('doesn’t try again when the import’s translation failed: the cook has waited once', async () => {
    const failed = { status: 'failed', language: 'he', code: 'translation_timeout' } as const;
    expect(await translateImported({ recipe, language: 'he', recipeId: 'r1', made: failed })).toEqual({
      status: 'failed',
      code: 'translation_timeout',
    });
    expect(mocks.translate).not.toHaveBeenCalled();
  });

  it('translates here when the import didn’t (an older server, a recipe adapted since), and says so first', async () => {
    const order: string[] = [];
    mocks.translate.mockImplementation(async () => {
      order.push('translate');
      return { status: 'ok', translation_version: 2, recipe: hebrew };
    });
    const result = await translateImported({
      recipe,
      language: 'he',
      recipeId: 'r1',
      onTranslating: (from, to) => order.push(`${from}>${to}`),
    });
    expect(order).toEqual(['en>he', 'translate']);
    expect(result).toMatchObject({ status: 'ok', content: { title: 'מרק עדשים' } });
    expect(mocks.upsert).toHaveBeenCalledWith('r1', 'he', expect.objectContaining({ title: 'מרק עדשים' }));
  });

  it('ignores a translation into another language than the app is in now', async () => {
    await translateImported({ recipe, language: 'he', recipeId: 'r1', made: { ...made, language: 'es' } });
    expect(mocks.translate).toHaveBeenCalledTimes(1);
  });

  it('gives the reason when translating fails, or the translation can’t be stored', async () => {
    mocks.translate.mockResolvedValue({ status: 'failed', code: 'daily_limit', message: 'Limit reached' });
    expect(await translateImported({ recipe, language: 'he', recipeId: 'r1' })).toEqual({
      status: 'failed',
      code: 'daily_limit',
      message: 'Limit reached',
    });
    mocks.upsert.mockRejectedValue(new Error('offline'));
    expect(await translateImported({ recipe, language: 'he', recipeId: 'r1', made })).toEqual({ status: 'failed', code: 'save_failed' });
    mocks.translate.mockRejectedValue(new Error('offline'));
    expect(await translateImported({ recipe, language: 'he', recipeId: 'r1' })).toEqual({ status: 'failed' });
  });

  it('a stored translation that can’t be read is made again, not an error', async () => {
    mocks.fetch.mockRejectedValue(new Error('offline'));
    expect((await translateImported({ recipe, language: 'he', recipeId: 'r1', made })).status).toBe('ok');
  });

  it('a recipe that isn’t saved: nothing looked up or stored, the content handed back for the draft', async () => {
    expect(await translateImported({ recipe, language: 'he', made })).toMatchObject({ status: 'ok', content: { title: 'מרק עדשים' } });
    expect(await translateImported({ recipe, language: 'he' })).toMatchObject({ status: 'ok', content: { title: 'מרק עדשים' } });
    expect([mocks.fetch.mock.calls, mocks.upsert.mock.calls]).toEqual([[], []]);
    expect(mocks.translate).toHaveBeenCalledTimes(1);
  });
});
