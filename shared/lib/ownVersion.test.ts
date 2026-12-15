import { describe, expect, it } from 'vitest';

import { isOwnVersion, ownVersionAfter, untouchedSince } from './ownVersion';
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

  it('ignores headings and the order of the rows, which the server adds to old recipes', () => {
    const [cream] = saved.ingredients;
    const before = { ...saved, ingredients: [cream, coconut[0]] };
    const after = [{ ...coconut[0], part: 'For the sauce' }, { ...cream, part: 'To serve' }];
    expect(ownVersionAfter(before, { ...before, ingredients: after })).toBe(false);
    expect(ownVersionAfter(before, { ...before, ingredients: after.slice(1) })).toBe(true);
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

describe('untouchedSince', () => {
  it('ignores what the server fills in, a heart and a new name', () => {
    expect(untouchedSince(saved, { ...saved, title: 'Mine', is_favorite: true, diets: ['vegetarian'] as never })).toBe(true);
  });

  it('sees an edit, a swap, an adaptation, another serving count and calories set by hand', () => {
    expect(untouchedSince(saved, { ...saved, ingredients: coconut })).toBe(false);
    expect(untouchedSince(saved, { ...saved, own_version: true })).toBe(false);
    expect(untouchedSince(saved, { ...saved, kitchen_original: { ...saved } })).toBe(false);
    expect(untouchedSince(saved, { ...saved, servings: 4 })).toBe(false);
    expect(untouchedSince(saved, { ...saved, locked_fields: ['calories'] })).toBe(false);
  });
});
