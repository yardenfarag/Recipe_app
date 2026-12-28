import { describe, expect, it } from 'vitest';

import type { RecipeAppliance } from './appliances';
import { MEANING_MOST, meaningQuery } from './librarySearch';
import { filterAndSortRecipes, wordsFindSomething } from './recipeListQuery';
import type { Recipe } from '../types/recipe';

function recipe(id: string, title: string, ingredients: string[], patch: Partial<Recipe> = {}): Recipe {
  return {
    id,
    title,
    servings: 2,
    extraction_status: 'full',
    instructions: [],
    ingredients: ingredients.map((name) => ({ name, quantity: 1, unit: '' })),
    ...patch,
  };
}

const oven: RecipeAppliance = { key: 'oven', required: true, steps: [1], origin: 'source' };
const LIBRARY: Recipe[] = [
  recipe('curry', 'Chickpea curry', ['chickpeas', 'coconut milk'], { diets: ['vegan', 'vegetarian'], estimated_time_minutes: 25 }),
  recipe('hummus', 'Hummus', ['chickpeas', 'tahini'], { diets: ['vegan'], estimated_time_minutes: 10 }),
  recipe('brownies', 'Brownies', ['flour', 'eggs', 'chocolate'], { appliances: [oven], diets: ['vegetarian'], estimated_time_minutes: 50 }),
  recipe('mousse', 'Chocolate mousse', ['chocolate', 'cream'], { appliances: [], diets: ['vegetarian'], estimated_time_minutes: 20 }),
  recipe('cookies', 'Chocolate cookies', ['flour', 'butter', 'chocolate'], { appliances: [oven], estimated_time_minutes: 30 }),
];
const show = (searchQuery: string, scores: Record<string, number> | null = null, more = {}) =>
  filterAndSortRecipes(LIBRARY, {
    searchQuery,
    meaning: scores && Object.entries(scores).map(([id, score]) => ({ id, score })),
    ...more,
  }).map((r) => r.id);

describe('the Library search', () => {
  it('shows what the words find first, then the rest by how near it is', () => {
    expect(show('chocolate dessert')).toEqual([]);
    expect(show('chocolate cookies', { brownies: 0.5, mousse: 0.55, cookies: 0.52 })).toEqual(['cookies', 'mousse', 'brownies']);
  });

  it('drops what is far behind the best answer, and shows only so many', () => {
    expect(show('creamy with beans', { curry: 0.5, hummus: 0.4, brownies: 0.29 })).toEqual(['curry', 'hummus']);
    const many = Array.from({ length: 30 }, (_, i) => recipe(`r${i}`, `Dish ${i}`, []));
    const meaning = many.map(({ id }) => ({ id, score: 0.5 }));
    expect(filterAndSortRecipes(many, { searchQuery: 'warm soup', meaning })).toHaveLength(MEANING_MOST);
  });

  it('keeps the conditions in both searches, and measures from the best answer that keeps them', () => {
    expect(show('dessert without baking', { brownies: 0.6, cookies: 0.55, mousse: 0.4 })).toEqual(['mousse']);
    expect(show('chocolate without eggs')).toEqual(['cookies', 'mousse']);
    expect(show('chocolate under 30 minutes')).toEqual(['cookies', 'mousse']);
    expect(show('vegan under 20 minutes')).toEqual(['hummus']);
  });

  it('puts the whole list in an order the cook chose', () => {
    expect(show('chocolate cookies', { brownies: 0.5, mousse: 0.55 }, { sort: 'time_asc' })).toEqual(['mousse', 'cookies', 'brownies']);
  });

  it('stays inside the open collection and the tags, and ignores a recipe that is gone', () => {
    expect(show('creamy beans', { curry: 0.5, hummus: 0.5 }, { recipeIdAllowlist: new Set(['hummus']) })).toEqual(['hummus']);
    expect(show('creamy beans', { deleted: 0.5 })).toEqual([]);
  });

  it('still finds a recipe by its own name', () => {
    const named = recipe('nb', 'No-bake cheesecake', ['cream cheese'], { appliances: [oven] });
    expect(filterAndSortRecipes([named], 'no-bake cheesecake')).toHaveLength(1);
  });
});

describe('meaningQuery', () => {
  const asks = (query: string) => meaningQuery(query, wordsFindSomething(LIBRARY, query));

  it('asks for longer searches', () => {
    expect(asks('  something   creamy with chickpeas ')).toBe('something creamy with chickpeas');
    expect(asks('vegan dessert')).toBe('vegan dessert');
  });

  it('answers one word on the device, unless it finds nothing', () => {
    expect(asks('chickpeas')).toBeNull();
    expect(asks('galletas')).toBe('galletas');
  });

  it('has nothing to ask when only conditions or filler were typed', () => {
    for (const query of ['', 'ab', 'something with', 'vegan under 30 minutes', 'בלי ביצים']) expect(asks(query)).toBeNull();
  });

  it('never sends more than the server takes', () => {
    expect(meaningQuery('soup '.repeat(100), true)).toHaveLength(200);
  });
});
