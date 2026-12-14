import { describe, expect, it } from 'vitest';

import { sampleRecipe } from './sampleRecipe';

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
