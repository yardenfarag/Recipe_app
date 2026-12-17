import { describe, expect, it } from 'vitest';

import { EMPTY_KITCHEN_PROFILE, type KitchenProfile } from './kitchenProfile';
import { madeYours, needsFitting, offersMakeItMine, pairSwaps, swapsSinceOriginal, type MadeYoursInput } from './madeYours';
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

describe('pairSwaps, in a recipe made of parts', () => {
  const part = (heading: string, ...names: string[]) => list(...names).map((ingredient) => ({ ...ingredient, part: heading }));
  const vegan = profile({ diets: ['vegan'] });

  it('lists the same swap in two parts once', () => {
    const before = [...part('For the dough', 'Flour', 'Butter'), ...part('For the sauce', 'Butter', 'Garlic')];
    const after = [...part('For the dough', 'Flour', 'Olive oil'), ...part('For the sauce', 'Olive oil', 'Garlic')];
    expect(pairSwaps(before, after, vegan)).toEqual([{ from: 'Butter', to: 'Olive oil', because: { kind: 'diet', diet: 'vegan' } }]);
  });

  it('sees a swap in one part when the other keeps the ingredient', () => {
    const before = [...part('For the dough', 'Flour', 'Butter'), ...part('For the sauce', 'Butter', 'Garlic')];
    const after = [...part('For the dough', 'Flour', 'Olive oil'), ...part('For the sauce', 'Butter', 'Garlic')];
    expect(pairSwaps(before, after, profile())).toEqual([{ from: 'Butter', to: 'Olive oil', because: null }]);
  });

  it('lists nothing when headings added later moved the rows, rather than pair the wrong ones', () => {
    const before = list('Butter', 'Apples', 'Flour', 'Cream');
    const after = [...part('For the crust', 'Olive oil', 'Flour'), ...part('For the filling', 'Apples', 'Coconut milk')];
    expect(pairSwaps(before, after, vegan)).toEqual([]);
    const inOrder = [...part('For the crust', 'Olive oil', 'Apples'), ...part('For the filling', 'Flour', 'Coconut milk')];
    expect(pairSwaps(before, inOrder, vegan)).toHaveLength(2);
  });

  it('does not call an ingredient that went to another part left out', () => {
    const before = [...part('For the dough', 'Flour', 'Salt'), ...part('For the sauce', 'Garlic')];
    const after = [...part('For the dough', 'Flour'), ...part('For the sauce', 'Garlic', 'Salt')];
    expect(pairSwaps(before, after, profile())).toEqual([]);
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

  it('says when the change came from their own note, unless there are swaps to name (PIN-237)', () => {
    const kinds = (patch: Partial<MadeYoursInput>) => madeYours({ ...input, adapted: true, fromNote: true, ...patch }).map((item) => item.kind);
    expect(kinds({})).toContain('note');
    expect(kinds({ fromNote: false })).toContain('adapted');
    expect(kinds({ swaps: [{ from: 'Cream', to: 'Coconut milk', because: null }] })).not.toContain('note');
  });
});

describe('what is at home', () => {
  it('counts an ingredient two parts use once', () => {
    const items = madeYours({
      ingredients: list('Butter', 'Flour', 'Butter, softened', 'Garlic'),
      ownServings: 4,
      servings: 4,
      adapted: false,
      swaps: [],
      profile: profile(),
      system: 'metric',
      homeNames: ['garlic'],
    });
    expect(items.find((item) => item.kind === 'pantry')).toEqual({ kind: 'pantry', have: 1, total: 3, missing: ['Butter', 'Flour'] });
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

describe('needsFitting: a recipe saved from the Hub, with every recipe to be made theirs (PIN-233)', () => {
  const pasta = (names: string[], diets: string[] | null = ['vegetarian']) => ({
    ingredients: names.map((name) => ({ name, quantity: 1, unit: 'cup' })),
    diets: diets as never,
    extraction_status: 'full' as const,
  });
  const cook = (more: Partial<KitchenProfile> = {}): KitchenProfile => ({ ...EMPTY_KITCHEN_PROFILE, autoApplyOnExtract: true, ...more });

  it('when it was checked and misses a diet', () => {
    expect(needsFitting(cook({ diets: ['vegan'] }), pasta(['penne']))).toBe(true);
    expect(needsFitting(cook({ diets: ['vegetarian'] }), pasta(['penne']))).toBe(false);
    expect(needsFitting(cook({ diets: ['vegan'] }), pasta(['penne'], null))).toBe(false);
    expect(needsFitting(cook({ diets: ['healthier'] }), pasta(['penne']))).toBe(false);
  });

  it('when it has an allergy or a dislike of theirs, in either language', () => {
    expect(needsFitting(cook({ allergies: ['peanuts'] }), pasta(['peanut butter']))).toBe(true);
    expect(needsFitting(cook({ otherAllergies: ['בשר'] }), pasta(['beef strips']))).toBe(true);
    expect(needsFitting(cook({ dislikes: ['cilantro'] }), pasta(['fresh cilantro']))).toBe(true);
    expect(needsFitting(cook({ dislikes: ['גזר'] }), pasta(['carrot']))).toBe(false);
    expect(needsFitting(cook({ dislikes: ['גזר'] }), pasta(['carrot']), ['גזר'])).toBe(true);
  });

  it('when it has a food they always swap, and not what they swap it for', () => {
    const swaps = cook({ alwaysSwap: [{ from: 'butter', to: 'vegan butter' }, { from: 'oil', to: 'olive oil' }] });
    expect(needsFitting(swaps, pasta(['melted butter']))).toBe(true);
    expect(needsFitting(swaps, pasta(['vegan butter', 'olive oil']))).toBe(false);
    expect(needsFitting(swaps, pasta(['peanut butter']))).toBe(false);
  });

  it('not for servings or a nudge alone, nor for a recipe that can’t be adapted', () => {
    expect(needsFitting(cook({ defaultServings: 6, tweaks: [{ kind: 'less', food: 'penne' }] } as never), pasta(['penne']))).toBe(false);
    const vegan = cook({ diets: ['vegan'] });
    expect(needsFitting(vegan, { ...pasta(['penne']), kitchen_adapted_summary: 'x' })).toBe(false);
    expect(needsFitting(vegan, { ...pasta(['penne']), extraction_status: 'partial' })).toBe(false);
    expect(needsFitting(vegan, pasta([]))).toBe(false);
  });

  it('keeps the offer when fitting a swap did not work', () => {
    const swaps = cook({ alwaysSwap: [{ from: 'butter', to: 'olive oil' }] });
    expect(offersMakeItMine({ profile: swaps, recipe: pasta(['butter']), justSaved: false })).toBe(true);
    expect(offersMakeItMine({ profile: { ...swaps, autoApplyOnExtract: false }, recipe: pasta(['butter']), justSaved: false })).toBe(false);
  });
});

describe('a treat for a pet (PIN-243)', () => {
  const liver = { ingredients: list('chicken liver', 'peanut butter'), diets: [], extraction_status: 'full' as const };
  const vegan = profile({ diets: ['vegan'], alwaysSwap: [{ from: 'peanut butter', to: 'tahini' }], autoApplyOnExtract: true });

  it('is never rewritten for the cook, nor offered to be', () => {
    expect(needsFitting(vegan, liver)).toBe(true);
    expect(needsFitting(vegan, { ...liver, treat_for: ['dog'] })).toBe(false);
    expect(offersMakeItMine({ profile: vegan, recipe: liver, justSaved: true })).toBe(true);
    expect(offersMakeItMine({ profile: vegan, recipe: { ...liver, treat_for: ['cat'] }, justSaved: true })).toBe(false);
  });
});
