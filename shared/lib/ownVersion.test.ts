import { describe, expect, it } from 'vitest';

import { isOwnVersion, ownVersionAfter } from './ownVersion';
import type { Recipe } from '../types/recipe';

const saved: Recipe = {
  id: '1',
  title: 'Pasta',
  servings: 2,
  extraction_status: 'full',
  extraction_source: 'web',
  ingredients: [{ name: 'Cream', quantity: 1, unit: 'cup' }],
  instructions: [{ step: 1, text: 'Boil' }],
};
const coconut = [{ name: 'Coconut milk', quantity: 1, unit: 'cup' }];

// The same cases as supabase/tests/recipe_own_version.sql.
describe('ownVersionAfter', () => {
  it('ignores a new name, another serving count and grams filled in', () => {
    const grams = [{ ...saved.ingredients[0], metric: { quantity: 240, unit: 'ml' } }];
    expect(ownVersionAfter(saved, { ...saved, title: 'Mine', servings: 4, ingredients: grams })).toBe(false);
  });

  it('follows an adaptation and the way back', () => {
    const adapted: Recipe = { ...saved, ingredients: coconut, kitchen_adapted_summary: 'Dairy-free', kitchen_original: { ...saved } };
    expect(ownVersionAfter(saved, adapted)).toBe(true);
    expect(ownVersionAfter({ ...adapted, own_version: true }, saved)).toBe(false);
  });

  it('marks a remix or an edit, and keeps the mark', () => {
    expect(ownVersionAfter(saved, { ...saved, ingredients: coconut })).toBe(true);
    expect(ownVersionAfter({ ...saved, own_version: true }, saved)).toBe(true);
  });

  it('leaves out written recipes and repairs', () => {
    expect(ownVersionAfter(saved, { ...saved, extraction_source: 'manual', ingredients: coconut })).toBe(false);
    expect(ownVersionAfter({ ...saved, extraction_status: 'partial' }, { ...saved, ingredients: coconut })).toBe(false);
  });
});

describe('isOwnVersion', () => {
  it('works before the database has the mark', () => {
    expect(isOwnVersion({ kitchen_adapted_summary: 'Vegan' })).toBe(true);
    expect(isOwnVersion({})).toBe(false);
  });
});
