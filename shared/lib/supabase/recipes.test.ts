import { beforeEach, describe, expect, it, vi } from 'vitest';

import { isFirstCookEver, recipeContentUpdateRow, saveAdaptedRecipe, saveRecipe, setRecipeTags, updateRecipeContent } from './recipes';
import type { Recipe } from '../../types/recipe';

const mocks = vi.hoisted(() => {
  const calls: { table: string; method: string; args: unknown[] }[] = [];
  const results: Record<string, { data: unknown; error: unknown }> = {};
  function chain(table: string) {
    const node: Record<string, unknown> = {};
    for (const method of ['select', 'insert', 'update', 'delete', 'eq', 'or', 'is']) {
      node[method] = (...args: unknown[]) => {
        calls.push({ table, method, args });
        return node;
      };
    }
    node.single = () => {
      // A list answers one read at a time (the row before a save, then the saved row).
      const result = results[table];
      if (Array.isArray(result)) return Promise.resolve(result.shift() ?? { data: null, error: null });
      return Promise.resolve(result ?? { data: null, error: null });
    };
    node.maybeSingle = node.single;
    node.limit = () => {
      const result = results[table];
      return result instanceof Promise ? result : Promise.resolve(result ?? { data: [], error: null });
    };
    node.then = (resolve: (value: unknown) => void) => resolve({ error: null });
    return node;
  }
  return {
    calls,
    results,
    from: vi.fn((table: string) => chain(table)),
    getUser: vi.fn(() => Promise.resolve({ data: { user: { id: 'user-1' } }, error: null })),
    invoke: vi.fn(() => Promise.resolve({ data: null, error: null })),
  };
});

vi.mock('./client', () => ({
  supabase: { from: mocks.from, auth: { getUser: mocks.getUser }, functions: { invoke: mocks.invoke } },
}));

const OVEN = [{ key: 'oven' as const, required: true, steps: [1], origin: 'source' as const }];

const base = {
  title: 'Cake',
  servings: 4,
  ingredients: [{ name: 'flour', quantity: 200, unit: 'g' }],
  instructions: [{ step: 1, text: 'Bake at 180°C.' }],
};

function updatePayload(): Record<string, unknown> {
  const call = mocks.calls.find((c) => c.table === 'recipes' && c.method === 'update');
  return call?.args[0] as Record<string, unknown>;
}

beforeEach(() => {
  mocks.calls.length = 0;
  for (const key of Object.keys(mocks.results)) delete mocks.results[key];
});

describe('recipeContentUpdateRow: appliances (ADR 017)', () => {
  it('leaves appliances alone when they are not given', () => {
    expect(recipeContentUpdateRow(base)).not.toHaveProperty('appliances');
    expect(recipeContentUpdateRow({ ...base, appliances: undefined })).not.toHaveProperty('appliances');
  });

  it('writes a new list, an empty list, or null exactly as given', () => {
    expect(recipeContentUpdateRow({ ...base, appliances: OVEN }).appliances).toEqual(OVEN);
    expect(recipeContentUpdateRow({ ...base, appliances: [] }).appliances).toEqual([]);
    expect(recipeContentUpdateRow({ ...base, appliances: null })).toHaveProperty('appliances', null);
  });

  it('keeps the existing optional-field rules', () => {
    const row = recipeContentUpdateRow({ ...base, cost_estimate: null, tags: undefined, kitchen_original: null });
    expect(row).toHaveProperty('cost_estimate', null);
    expect(row).toHaveProperty('kitchen_original', null);
    expect(row).not.toHaveProperty('tags');
  });

  it('carries appliances inside the kitchen auto-apply snapshot, so revert can restore them', () => {
    const kitchen_original = { ...base, appliances: OVEN };
    expect(recipeContentUpdateRow({ ...base, kitchen_original }).kitchen_original).toEqual(kitchen_original);
  });
});

describe('updateRecipeContent', () => {
  it('sends appliances to the recipes row when a remix changed them', async () => {
    mocks.results.recipes = { data: { id: 'r1', ...base, appliances: OVEN }, error: null };
    await updateRecipeContent('r1', { ...base, appliances: OVEN });
    expect(updatePayload().appliances).toEqual(OVEN);
  });

  it('does not touch appliances for an edit that did not change them (e.g. a swap)', async () => {
    mocks.results.recipes = { data: { id: 'r1', ...base }, error: null };
    await updateRecipeContent('r1', base);
    expect(updatePayload()).not.toHaveProperty('appliances');
  });

  const translationsDeleted = () => mocks.calls.some((c) => c.table === 'recipe_translations' && c.method === 'delete');

  it('writes a new language with the text, and drops the translations made from the old one (PIN-187)', async () => {
    // The same words under a new label still count: the stored translations name the wrong source.
    mocks.results.recipes = { data: { id: 'r1', ...base, source_language: 'en' }, error: null };
    await updateRecipeContent('r1', { ...base, source_language: 'es' });
    expect(updatePayload()).toMatchObject({ title: 'Cake', source_language: 'es' });
    expect(translationsDeleted()).toBe(true);
  });

  it('leaves the language and the translations alone when neither the text nor the language changed', async () => {
    mocks.results.recipes = { data: { id: 'r1', ...base, source_language: 'es' }, error: null };
    await updateRecipeContent('r1', base);
    expect(updatePayload()).not.toHaveProperty('source_language');
    expect(translationsDeleted()).toBe(false);

    mocks.calls.length = 0;
    await updateRecipeContent('r1', { ...base, source_language: 'es' });
    expect(translationsDeleted()).toBe(false);
  });

  it('asks for the diets again when the saved ingredient names changed (PIN-77)', async () => {
    mocks.invoke.mockClear();
    mocks.results.recipes = { data: { id: 'r1', ...base }, error: null };
    await updateRecipeContent('r1', base);
    expect(mocks.invoke).not.toHaveBeenCalled();

    // The row read before the save still had flour; the save answers with tofu.
    const tofu = { ...base, ingredients: [{ name: 'tofu', quantity: 200, unit: 'g' }] };
    mocks.results.recipes = [
      { data: { id: 'r1', ...base }, error: null },
      { data: { id: 'r1', ...tofu, diets: null }, error: null },
    ] as never;
    await updateRecipeContent('r1', tofu);
    expect(mocks.invoke).toHaveBeenCalledWith('label-recipe-diets', { body: { recipe_id: 'r1' } });
  });
});

describe('setRecipeTags', () => {
  it('locks tags set by hand, so a background recalculation never overwrites them (ADR 018)', async () => {
    mocks.results.recipes = { data: { locked_fields: ['calories'] }, error: null };
    await setRecipeTags('r1', ['soup', 'winter']);
    expect(updatePayload()).toEqual({ tags: ['soup', 'winter'], locked_fields: ['calories', 'tags'] });
  });

  it('keeps tags locked once, and works for a recipe with no locks yet', async () => {
    mocks.results.recipes = { data: { locked_fields: ['tags'] }, error: null };
    await setRecipeTags('r1', ['soup']);
    expect(updatePayload().locked_fields).toEqual(['tags']);

    mocks.calls.length = 0;
    mocks.results.recipes = { data: {}, error: null };
    await setRecipeTags('r1', ['soup']);
    expect(updatePayload().locked_fields).toEqual(['tags']);
  });
});

describe('saveRecipe', () => {
  it('saves the appliances that came with an extracted draft', async () => {
    mocks.results.recipes = { data: { id: 'new' }, error: null };
    const draft = { ...base, extraction_status: 'full', appliances: OVEN } as Omit<Recipe, 'id' | 'created_at' | 'user_id'>;
    await saveRecipe(draft);
    const insert = mocks.calls.find((c) => c.table === 'recipes' && c.method === 'insert');
    expect((insert?.args[0] as Record<string, unknown>).appliances).toEqual(OVEN);
  });

  it('saves a draft from before PIN-26 without an appliances field', async () => {
    mocks.results.recipes = { data: { id: 'new' }, error: null };
    await saveRecipe({ ...base, extraction_status: 'full' } as Omit<Recipe, 'id' | 'created_at' | 'user_id'>);
    const insert = mocks.calls.find((c) => c.table === 'recipes' && c.method === 'insert');
    expect(insert?.args[0]).not.toHaveProperty('appliances');
  });
});

describe('isFirstCookEver', () => {
  beforeEach(() => {
    delete mocks.results.recipe_cooks;
  });

  it('is true when no other recipe, saved or deleted, was cooked', async () => {
    mocks.calls.length = 0;
    expect(await isFirstCookEver('r1')).toBe(true);
    expect(mocks.calls).toContainEqual({
      table: 'recipe_cooks',
      method: 'or',
      args: ['recipe_id.is.null,recipe_id.neq.r1'],
    });
  });

  it('is false once something else was cooked, and when the check fails', async () => {
    mocks.results.recipe_cooks = { data: [{ id: 'c1' }], error: null };
    expect(await isFirstCookEver('r1')).toBe(false);
    mocks.results.recipe_cooks = { data: null, error: { message: 'offline' } };
    expect(await isFirstCookEver('r1')).toBe(false);
  });

  it('gives up on a slow answer', async () => {
    vi.useFakeTimers();
    try {
      mocks.results.recipe_cooks = new Promise(() => undefined) as never;
      const answer = isFirstCookEver('r1');
      await vi.advanceTimersByTimeAsync(1500);
      expect(await answer).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('saveAdaptedRecipe (PIN-233)', () => {
  const before: Recipe = { ...base, id: 'r1', extraction_status: 'full', source_language: 'en' };
  const adapted = {
    ...before,
    ingredients: [{ name: 'rice flour', quantity: 200, unit: 'g' }],
    kitchen_adapted_summary: 'Gluten-free.',
    kitchen_original: { ...base, language: 'en' },
  };
  const answers = (...rows: unknown[]) => {
    mocks.results.recipes = rows.map((data) => ({ data, error: null })) as never;
  };

  it('saves it over the recipe as it was, only while nothing was adapted or changed', async () => {
    answers(before, { ...adapted, own_version: true });
    await expect(saveAdaptedRecipe(before, adapted)).resolves.toMatchObject({ own_version: true });
    expect(updatePayload()).toMatchObject({ kitchen_adapted_summary: 'Gluten-free.', kitchen_original: { title: 'Cake', language: 'en' } });
    const conditions = mocks.calls.filter((call) => call.table === 'recipes' && (call.method === 'is' || call.method === 'eq'));
    expect(conditions.map((call) => call.args)).toEqual(
      expect.arrayContaining([['own_version', false], ['kitchen_adapted_summary', null], ['kitchen_original', null]]),
    );
    expect(mocks.calls.some((call) => call.table === 'recipe_translations' && call.method === 'delete')).toBe(true);
  });

  it.each([
    ['edited', { ...before, ingredients: [{ name: 'spelt flour', quantity: 200, unit: 'g' }], own_version: true }],
    ['deleted', null],
  ])('writes nothing over a recipe the cook %s', async (_what, now) => {
    answers(now);
    await expect(saveAdaptedRecipe(before, adapted)).resolves.toBeNull();
    expect(updatePayload()).toBeUndefined();
  });

  it('gives null when it changed between the read and the write', async () => {
    answers(before, null);
    await expect(saveAdaptedRecipe(before, adapted)).resolves.toBeNull();
  });

  it('keeps a new name', async () => {
    const renamed = { ...before, title: 'Birthday cake' };
    answers(renamed, { ...adapted, title: 'Birthday cake' });
    await saveAdaptedRecipe(before, adapted);
    expect(updatePayload()).toMatchObject({ title: 'Birthday cake', kitchen_original: { title: 'Birthday cake' } });
  });
});
