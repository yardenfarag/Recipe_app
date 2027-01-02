import { describe, expect, it } from 'vitest';

import { recipeNames, type ListRecipe } from './recipeNames';

const row = (name: string, quantity = 1) => ({ name, quantity, unit: '' });
const soup: ListRecipe = {
  id: 'soup',
  title: 'Onion soup',
  source_language: 'en',
  ingredients: [row('onion, diced', 2), row('fine sea salt')],
  translations: { he: { title: 'מרק בצל', ingredients: [row('בצל, קצוץ', 2), row('מלח ים דק')] } },
};
const item = (name: string, ...sourceRecipeIds: string[]) => ({ name, sourceRecipeIds });

describe('what the recipes call it', () => {
  it('finds the translation, from the name in either language', () => {
    const names = recipeNames([soup], 'he');
    const onion = { own: { language: 'en', name: 'onion, diced' }, shown: { language: 'he', name: 'בצל, קצוץ' } };
    expect(names.find(item('Onion,  diced', 'soup'))).toEqual(onion);
    expect(names.find(item('בצל, קצוץ', 'soup'))).toEqual(onion);
    expect(names.titleOf('soup')).toBe('מרק בצל');
  });

  it('a line saved in Hebrew reads in the recipe’s own language in an English app', () => {
    const names = recipeNames([soup], 'en');
    expect(names.find(item('בצל, קצוץ', 'soup'))).toEqual({ own: { language: 'en', name: 'onion, diced' }, shown: null });
    expect(names.titleOf('soup')).toBe('Onion soup');
  });

  it('has no translation yet: none is made up', () => {
    const names = recipeNames([soup], 'ru');
    expect(names.find(item('onion, diced', 'soup'))).toEqual({ own: { language: 'en', name: 'onion, diced' }, shown: null });
    expect(names.titleOf('soup')).toBe('Onion soup');
  });

  it('leaves out a translation that no longer matches the recipe row for row', () => {
    const changed = { ...soup, ingredients: [row('leek', 3), row('fine sea salt')] };
    expect(recipeNames([changed], 'he').find(item('leek', 'soup'))).toMatchObject({ shown: null });
  });

  it('tells a name the cook changed from a recipe it can’t see', () => {
    const names = recipeNames([soup], 'he');
    expect(names.find(item('shallots', 'soup'))).toBeNull();
    expect(names.find(item('shallots', 'someone-elses'))).toBeUndefined();
    expect(names.find(item('shallots'))).toBeUndefined();
  });
});
