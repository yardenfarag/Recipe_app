import { describe, expect, it } from 'vitest';

import { EMPTY_KITCHEN_PROFILE, type KitchenProfile } from './kitchenProfile';
import { madeYours, offersMakeItMine, pairSwaps, swapsSinceOriginal, type MadeYoursInput } from './madeYours';
import type { Ingredient } from '../types/recipe';

const list = (...names: string[]): Ingredient[] => names.map((name) => ({ name, quantity: 1, unit: 'cup' }));
const profile = (over: Partial<KitchenProfile> = {}): KitchenProfile => ({ ...EMPTY_KITCHEN_PROFILE, ...over });

describe('pairSwaps', () => {
  it('pairs what went with what came in its place, and says why', () => {
    const swaps = pairSwaps(
      list('Penne', 'Heavy cream', 'Garlic', 'Parmesan', 'Fresh cilantro'),
      list('Penne', 'Coconut milk', 'Garlic', 'Nutritional yeast'),
      profile({ diets: ['dairy_free'], dislikes: ['cilantro'] }),
    );
    expect(swaps).toEqual([
      { from: 'Heavy cream', to: 'Coconut milk', because: { kind: 'diet', diet: 'dairy_free' } },
      { from: 'Parmesan', to: 'Nutritional yeast', because: { kind: 'diet', diet: 'dairy_free' } },
      { from: 'Fresh cilantro', to: null, because: expect.objectContaining({ kind: 'dislike' }) },
    ]);
  });

  it('does not call a rename, a move or an addition a swap', () => {
    expect(pairSwaps(list('Parsley', 'Salt', 'Penne'), list('Fresh parsley', 'Penne', 'Salt', 'Lemon'), profile())).toEqual([]);
  });

  it('sees a vegan or gluten-free version of the same food as a swap', () => {
    expect(pairSwaps(list('Butter', 'Flour'), list('Vegan butter', 'Gluten-free flour'), profile())).toHaveLength(2);
  });
});

describe('swapsSinceOriginal', () => {
  it('lists nothing when the original is in another language', () => {
    const recipe = {
      title: 'פסטה',
      ingredients: list('פנה', 'חלב קוקוס'),
      instructions: [{ step: 1, text: 'לבשל' }],
      source_language: 'he',
      kitchen_original: { title: 'Pasta', servings: 2, ingredients: list('Penne', 'Cream'), instructions: [], language: 'en' },
    };
    expect(swapsSinceOriginal(recipe, profile())).toEqual([]);
  });
});

describe('madeYours', () => {
  const input: MadeYoursInput = {
    ingredients: list('Penne', 'Garlic', 'Coconut milk', 'Salt'),
    ownServings: 4,
    servings: 4,
    adapted: false,
    swaps: [],
    profile: profile(),
    system: 'metric',
    homeNames: [],
  };

  it('says nothing about a recipe nobody fitted', () => {
    expect(madeYours(input)).toEqual([]);
  });

  it('lists what was done, in order', () => {
    const items = madeYours({
      ...input,
      servings: 2,
      adapted: true,
      swaps: [{ from: 'Cream', to: 'Coconut milk', because: null }],
      profile: profile({ tweaks: [{ kind: 'less', food: 'garlic' }, { kind: 'more', food: 'basil' }] }),
      homeNames: ['garlic', 'penne'],
    });
    expect(items.map((item) => item.kind)).toEqual(['servings', 'units', 'swaps', 'tweak', 'pantry']);
    expect(items[4]).toEqual({ kind: 'pantry', have: 2, total: 3, missing: ['Coconut milk'] });
  });
});

describe('offersMakeItMine', () => {
  const recipe = { ingredients: list('Penne', 'Heavy cream'), extraction_status: 'full' as const };

  it('offers when the recipe may not fit', () => {
    expect(offersMakeItMine({ profile: profile({ diets: ['vegan'] }), recipe, justSaved: true })).toBe(true);
    expect(offersMakeItMine({ profile: profile({ diets: ['vegan'] }), recipe: { ...recipe, diets: [] }, justSaved: false })).toBe(true);
  });

  it('stays quiet otherwise', () => {
    expect(offersMakeItMine({ profile: profile(), recipe, justSaved: true })).toBe(false);
    expect(offersMakeItMine({ profile: profile({ diets: ['vegan'] }), recipe, justSaved: false })).toBe(false);
    expect(offersMakeItMine({ profile: profile({ diets: ['vegan'] }), recipe: { ...recipe, diets: ['vegan'] }, justSaved: true })).toBe(false);
    const vegan = profile({ diets: ['vegan'] });
    expect(offersMakeItMine({ profile: vegan, recipe: { ...recipe, kitchen_adapted_summary: 'x' }, justSaved: true })).toBe(false);
    expect(offersMakeItMine({ profile: vegan, recipe: { ...recipe, extraction_source: 'invented' }, justSaved: true })).toBe(false);
    // "Make it without these" is already there for it.
    expect(offersMakeItMine({ profile: { ...vegan, dislikes: ['penne'] }, recipe, justSaved: true })).toBe(false);
  });
});
