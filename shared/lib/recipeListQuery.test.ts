import { describe, expect, it } from 'vitest';

import { isOwnVersion } from './ownVersion';
import {
  applyQuickFilters,
  filterAndSortRecipes,
  getFavoriteRecipes,
  matchesQuickFilter,
  parseQuickFilters,
  toggleQuickFilter,
  type RecipeQuickFilter,
} from './recipeListQuery';
import { Recipe } from '../types/recipe';

function mockRecipe(overrides: Partial<Recipe> & Pick<Recipe, 'id' | 'title'>): Recipe {
  return {
    extraction_status: 'full',
    ingredients: [],
    instructions: [],
    servings: 2,
    ...overrides,
  };
}

describe('protein (PIN-166)', () => {
  const grams = (protein_g: number) => ({ protein_g, carbs_g: 10, fat_g: 10 });
  const soup = mockRecipe({ id: 'soup', title: 'Soup', calories: 900, servings: 10, nutrition: grams(100) });
  const chicken = mockRecipe({ id: 'chicken', title: 'Chicken', calories: 900, servings: 2, nutrition: grams(59) });
  const steak = mockRecipe({ id: 'steak', title: 'Steak', calories: 900, servings: 1, nutrition: grams(55) });
  const unknown = mockRecipe({ id: 'unknown', title: 'A stew', calories: 900 });
  const byHand = mockRecipe({ id: 'byHand', title: 'B stew', calories: 900, nutrition: grams(200), locked_fields: ['calories'] });
  const all = [soup, unknown, chicken, byHand, steak];

  it('sorts by protein in one serving, with recipes that have no estimate last', () => {
    expect(filterAndSortRecipes(all, '', 'protein_desc').map((r) => r.id)).toEqual(['steak', 'chicken', 'soup', 'unknown', 'byHand']);
  });

  it('keeps recipes that show 30 g or more a serving', () => {
    // Chicken is 29.5 g, which the recipe page shows as 30 g.
    expect(applyQuickFilters(all, ['highProtein']).map((r) => r.id)).toEqual(['chicken', 'steak']);
  });
});

describe('filterAndSortRecipes', () => {
  const recipes: Recipe[] = [
    mockRecipe({
      id: '1',
      title: 'Zebra Pasta',
      calories: 800,
      servings: 2,
      cost_estimate: '$$$',
      effort_level: 'Hard',
      created_at: '2026-01-01T00:00:00.000Z',
      ingredients: [{ name: 'pasta', quantity: 200, unit: 'g' }],
    }),
    mockRecipe({
      id: '2',
      title: 'Apple Salad',
      calories: 200,
      servings: 2,
      cost_estimate: '$',
      effort_level: 'Easy',
      created_at: '2026-02-01T00:00:00.000Z',
      ingredients: [{ name: 'apple', quantity: 1, unit: 'pc' }],
    }),
    mockRecipe({
      id: '3',
      title: 'Banana Bread',
      calories: 600,
      servings: 2,
      cost_estimate: '$$',
      effort_level: 'Medium',
      created_at: '2026-03-01T00:00:00.000Z',
    }),
  ];

  it('sorts by title A–Z', () => {
    const result = filterAndSortRecipes(recipes, '', 'title_asc');
    expect(result.map((r) => r.title)).toEqual(['Apple Salad', 'Banana Bread', 'Zebra Pasta']);
  });

  it('sorts by lowest calories per serving', () => {
    const result = filterAndSortRecipes(recipes, '', 'calories_asc');
    expect(result.map((r) => r.title)).toEqual(['Apple Salad', 'Banana Bread', 'Zebra Pasta']);
  });

  it('sorts by cheapest first', () => {
    const result = filterAndSortRecipes(recipes, '', 'cost_asc');
    expect(result[0].title).toBe('Apple Salad');
  });

  it('sorts by easiest effort first', () => {
    const result = filterAndSortRecipes(recipes, '', 'effort_asc');
    expect(result[0].title).toBe('Apple Salad');
  });

  it('filters by title', () => {
    const result = filterAndSortRecipes(recipes, 'banana', 'title_asc');
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('Banana Bread');
  });

  it('filters by ingredient name', () => {
    const result = filterAndSortRecipes(recipes, 'apple', 'newest');
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('Apple Salad');
  });

  it('filters by tag in search', () => {
    const withTags = [
      ...recipes,
      mockRecipe({
        id: '4',
        title: 'Mystery Bowl',
        tags: ['vegan', 'bowl'],
        created_at: '2026-04-01T00:00:00.000Z',
      }),
    ];
    const result = filterAndSortRecipes(withTags, 'vegan', 'newest');
    expect(result.map((r) => r.id)).toEqual(['4']);
  });

  it('OR-filters by selected tags', () => {
    const withTags = [
      mockRecipe({ id: 'a', title: 'A', tags: ['pasta', 'dinner'] }),
      mockRecipe({ id: 'b', title: 'B', tags: ['dessert'] }),
      mockRecipe({ id: 'c', title: 'C', tags: ['dinner'] }),
    ];
    const result = filterAndSortRecipes(withTags, {
      selectedTags: ['pasta', 'dessert'],
      sort: 'title_asc',
    });
    expect(result.map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('intersects collection allowlist with other filters', () => {
    const withTags = [
      mockRecipe({ id: 'a', title: 'A', tags: ['dinner'] }),
      mockRecipe({ id: 'b', title: 'B', tags: ['dinner'] }),
      mockRecipe({ id: 'c', title: 'C', tags: ['dessert'] }),
    ];
    const result = filterAndSortRecipes(withTags, {
      selectedTags: ['dinner'],
      recipeIdAllowlist: new Set(['b', 'c']),
      sort: 'title_asc',
    });
    expect(result.map((r) => r.id)).toEqual(['b']);
  });
});

describe('getFavoriteRecipes', () => {
  it('returns only favorited recipes', () => {
    const base: Recipe = {
      id: 'x',
      title: 'Test',
      extraction_status: 'full',
      ingredients: [],
      instructions: [],
      servings: 1,
    };
    const list = [
      { ...base, id: '1', is_favorite: true },
      { ...base, id: '2', is_favorite: false },
      { ...base, id: '3', is_favorite: true },
    ];
    expect(getFavoriteRecipes(list).map((r) => r.id)).toEqual(['1', '3']);
  });
});

describe('quick filters', () => {
  const library = [
    mockRecipe({ id: 'quick-veg', title: 'Quick veg', estimated_time_minutes: 20, tags: ['Vegetarian', 'dinner'] }),
    mockRecipe({ id: 'slow-vegan', title: 'Slow vegan', estimated_time_minutes: 90, tags: ['vegan'], platform: 'tiktok' }),
    mockRecipe({ id: 'tiktok-link', title: 'TikTok link', original_url: 'https://www.tiktok.com/@cook/video/1', last_cooked_at: '2026-11-01T00:00:00.000Z' }),
    mockRecipe({ id: 'untimed', title: 'Untimed', platform: 'web', original_url: 'https://example.com/not-tiktok.com/' }),
  ];
  const ids = (filters: RecipeQuickFilter[]) => applyQuickFilters(library, filters).map((r) => r.id);

  it('keeps everything when none is on', () => {
    expect(ids([])).toEqual(['quick-veg', 'slow-vegan', 'tiktok-link', 'untimed']);
  });

  it('under 30 minutes needs a time estimate', () => {
    expect(ids(['under30'])).toEqual(['quick-veg']);
  });

  it('veggie reads the vegetarian and vegan tags, whatever their case', () => {
    expect(ids(['veggie'])).toEqual(['quick-veg', 'slow-vegan']);
  });

  it('veggie trusts the diet check over the tags', () => {
    expect(matchesQuickFilter(mockRecipe({ id: 'a', title: 'A', diets: ['vegan'], tags: [] }), 'veggie')).toBe(true);
    expect(matchesQuickFilter(mockRecipe({ id: 'b', title: 'B', diets: [], tags: ['vegetarian'] }), 'veggie')).toBe(false);
  });

  it('never cooked leaves out anything with a cook date', () => {
    expect(ids(['neverCooked'])).toEqual(['quick-veg', 'slow-vegan', 'untimed']);
  });

  it('most of it at home uses the pantry, and lets everything through until that is read', () => {
    expect(applyQuickFilters(library, ['atHome'], (recipe) => recipe.id === 'untimed').map((r) => r.id)).toEqual(['untimed']);
    expect(ids(['atHome'])).toHaveLength(4);
  });

  it('your versions are exactly the recipes whose card carries the mark', () => {
    const yesNo = [true, false, undefined];
    const all = yesNo.flatMap((own_version) =>
      // A recipe adapted before the `own_version` column existed has only the summary.
      ['Dairy-free', undefined].flatMap((kitchen_adapted_summary) =>
        (['web', 'manual', undefined] as const).map((extraction_source) =>
          mockRecipe({
            id: [own_version, kitchen_adapted_summary, extraction_source].join('/'),
            title: 'Pasta',
            own_version,
            kitchen_adapted_summary,
            extraction_source,
          }),
        ),
      ),
    );
    const shown = applyQuickFilters(all, ['ownVersion']).map((r) => r.id);
    expect(shown).toEqual(all.filter(isOwnVersion).map((r) => r.id));
    expect(shown).toContain('/Dairy-free/web');
    expect(shown).toContain('true//');
    expect(shown.filter((id) => id.includes('manual') || id === '//web')).toEqual([]);
  });

  it('your versions work together with search and the other filters', () => {
    const mine = library.map((recipe) => ({ ...recipe, own_version: recipe.id !== 'slow-vegan' }));
    const found = filterAndSortRecipes(mine, { searchQuery: 'veg' });
    expect(applyQuickFilters(found, ['ownVersion']).map((r) => r.id)).toEqual(['quick-veg']);
    expect(applyQuickFilters(mine, ['ownVersion', 'neverCooked']).map((r) => r.id)).toEqual(['quick-veg', 'untimed']);
    expect(parseQuickFilters('ownVersion,veggie')).toEqual(['veggie', 'ownVersion']);
  });

  it('turns on and off', () => {
    expect(toggleQuickFilter(['veggie'], 'neverCooked')).toEqual(['veggie', 'neverCooked']);
    expect(toggleQuickFilter(['veggie', 'neverCooked'], 'veggie')).toEqual(['neverCooked']);
  });

  it('several filters must all match', () => {
    expect(ids(['veggie', 'under30'])).toEqual(['quick-veg']);
    expect(matchesQuickFilter(library[0], 'under30')).toBe(true);
  });

  it('reads them from an address and drops what it does not know', () => {
    expect(parseQuickFilters('veggie, under30,nope,tiktok')).toEqual(['under30', 'veggie']);
    expect(parseQuickFilters(null)).toEqual([]);
  });
});
