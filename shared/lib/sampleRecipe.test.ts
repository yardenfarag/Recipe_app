import { describe, expect, it } from 'vitest';

import en from '../i18n/locales/en';
import he from '../i18n/locales/he';
import { EMPTY_KITCHEN_PROFILE } from './kitchenProfile';
import { fitSampleRecipe, sampleRecipe, type SampleReader } from './sampleRecipe';

const answers = { diets: [], allergies: [], otherAllergies: [], dislikes: [] };
const changes = (given: Partial<Parameters<typeof sampleRecipe>[0]>) =>
  Object.fromEntries(sampleRecipe({ ...answers, ...given }).filter((row) => row.because).map((row) => [row.food, row.to]));

describe('sampleRecipe', () => {
  it('stays as it is with nothing to fit', () => {
    expect(changes({})).toEqual({});
  });

  it('fits diets and allergies', () => {
    expect(changes({ diets: ['dairy_free'] })).toEqual({ cream: 'coconutMilk', parmesan: 'nutritionalYeast' });
    expect(changes({ allergies: ['gluten'] })).toEqual({ penne: 'glutenFreePenne' });
    expect(changes({ diets: ['pescatarian'] })).toEqual({ chicken: 'salmon' });
    expect(changes({ otherAllergies: ['בשר'] })).toEqual({ chicken: 'tofu' });
    expect(changes({ diets: ['pescatarian'], allergies: ['meat'] })).toEqual({ chicken: 'salmon' });
    expect(changes({ diets: ['healthier'] })).toEqual({ cream: 'yogurt' });
  });

  it('never swaps in something else from their list', () => {
    expect(changes({ diets: ['vegan'], allergies: ['soy', 'gluten'], dislikes: ['Coconut'] })).toEqual({
      penne: 'glutenFreePenne',
      chicken: 'chickpeas',
      cream: 'cashewCream',
      parmesan: 'nutritionalYeast',
    });
  });

  it('shows a dislike being left out, in any language', () => {
    expect(changes({ dislikes: ['Cilantro'] })).toEqual({ cilantro: null });
    expect(changes({ dislikes: ['כוסברה'] })).toEqual({ cilantro: null });
    expect(changes({ dislikes: ['garlic'] })).toEqual({ garlic: null });
  });
});

describe('fitSampleRecipe', () => {
  const reader = (over: Partial<SampleReader> = {}): SampleReader => ({
    system: 'original',
    units: 'us',
    language: 'en',
    name: (food) => en.sampleRecipe.foods[food],
    ...over,
  });
  const fit = (profile: Partial<typeof EMPTY_KITCHEN_PROFILE>, over?: Partial<SampleReader>) =>
    fitSampleRecipe({ ...EMPTY_KITCHEN_PROFILE, ...profile }, reader(over));
  const amounts = (fitted: ReturnType<typeof fitSampleRecipe>) =>
    Object.fromEntries(fitted.lines.map((line) => [line.food, [line.posted, line.amount]]));

  it('halves the amounts for two and turns grams into cups and pounds', () => {
    const fitted = fit({ defaultServings: 2 });
    expect(amounts(fitted)).toEqual({
      penne: ['400 g', '2 cups'],
      chicken: ['450 g', '½ lb'],
      cream: ['240 ml', '½ cup'],
      parmesan: ['50 g', '¼ cup'],
      garlic: ['4 cloves', '2 cloves'],
      onion: ['1', '½'],
    });
    expect(fitted.posted).toEqual([{ kind: 'servings', count: 4 }, { kind: 'units', system: 'metric' }]);
    expect(fitted.mine).toEqual([{ kind: 'servings', count: 2 }, { kind: 'units', system: 'original' }]);
  });

  it('turns cups into grams for someone who weighs', () => {
    const fitted = fit({ defaultServings: 6 }, { system: 'metric', units: 'metric' });
    expect(amounts(fitted)).toMatchObject({ penne: ['4 cups', '600 g'], chicken: ['1 lb', '680 g'], garlic: ['4 cloves', '6 cloves'] });
  });

  it('keeps weights in grams for spoons and Metric', () => {
    expect(amounts(fit({}, { units: 'metric' }))).toMatchObject({ chicken: ['450 g', '450 g'], cream: ['240 ml', '1 cup'] });
  });

  it('still has something true to show when servings vary and nothing else was answered', () => {
    for (const system of ['original', 'metric'] as const) {
      const fitted = fit({}, { system });
      expect(fitted.lines.filter((line) => line.amount !== line.posted).length).toBeGreaterThan(3);
      // Only the measures changed, so only they are claimed. The recipe stays for four.
      expect(fitted.mine).toEqual([{ kind: 'units', system }]);
      expect(fitted.lines.find((line) => line.food === 'garlic')).toMatchObject({ posted: '4 cloves', amount: '4 cloves' });
    }
  });

  it('claims no change of servings for someone who cooks for four', () => {
    expect(fit({ defaultServings: 4 }).mine).toEqual([{ kind: 'units', system: 'original' }]);
  });

  it('says nothing about "less garlic", which the sample doesn’t show', () => {
    const tweaks = [{ kind: 'less' as const, food: 'garlic' }];
    expect(fit({ tweaks, defaultServings: 2 }).mine.map((item) => item.kind)).toEqual(['servings', 'units']);
  });

  it('gives a swapped food its own amount, and none to one left out', () => {
    const fitted = fit({ diets: ['dairy_free'], dislikes: ['Cilantro'], defaultServings: 2 });
    expect(amounts(fitted)).toMatchObject({
      cream: ['240 ml', '½ cup'],
      parmesan: ['50 g', '2 tbsp'],
      cilantro: ['10 g', null],
    });
    expect(fitted.mine.map((item) => item.kind)).toEqual(['servings', 'units', 'swaps']);
  });

  it('writes the units in the reader’s language', () => {
    const fitted = fit({ defaultServings: 2 }, { language: 'he', units: 'metric', name: (food) => he.sampleRecipe.foods[food] });
    expect(amounts(fitted)).toMatchObject({ penne: ['400 גרם', '2 כוסות'], chicken: ['450 גרם', '225 גרם'] });
  });

  it('never shows an empty, broken or zero amount, whoever asks', () => {
    for (const defaultServings of [undefined, 1, 2, 3, 5, 7, 24]) {
      for (const system of ['original', 'metric'] as const) {
        for (const diet of ['vegan', 'keto', 'high_protein', 'mediterranean', 'healthier', 'pescatarian'] as const) {
          for (const dislikes of [[], ['Olives'], ['Eggplant'], ['Tomato'], ['Chili'], ['Mushrooms']]) {
            for (const line of fit({ defaultServings, diets: [diet], dislikes }, { system }).lines) {
              expect(line.posted).toMatch(/[\d½¼]/);
              if (line.because && !line.to) expect(line.amount).toBeNull();
              else expect(line.amount).toMatch(/^([1-9]|0\.5|[⅛¼⅓⅜½⅝⅔¾⅞])/);
            }
          }
        }
      }
    }
  });
});
