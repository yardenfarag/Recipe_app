import { describe, expect, it } from 'vitest';

import cases from './petFoods.cases.json';
import { CHECK_LABEL_FOR_ONION_OR_GARLIC, PET_FOODS, PET_FOOD_KEYS, findLabelsToCheck, findPetFoods } from './petFoods';
import { foodMatcher } from './avoidList';

type Cases = Record<string, Record<string, { match: string[]; clear: string[] }>>;
const { _known_misses, ...byFood } = cases as unknown as Cases & { _known_misses: unknown };
const lists = { ...PET_FOODS, check_label: CHECK_LABEL_FOR_ONION_OR_GARLIC };

describe('foods that are bad for pets', () => {
  it('has cases for every food, in all five languages', () => {
    expect(Object.keys(byFood).sort()).toEqual(Object.keys(lists).sort());
    for (const languages of Object.values(byFood)) expect(Object.keys(languages).sort()).toEqual(['ar', 'en', 'es', 'he', 'ru']);
  });

  for (const food of Object.keys(lists) as (keyof typeof lists)[]) {
    it(`finds ${food} and nothing that only sounds like it`, () => {
      const matches = foodMatcher(lists[food]);
      for (const [language, { match, clear }] of Object.entries(byFood[food])) {
        expect(match.filter((name) => !matches(name)), `${language}: missed`).toEqual([]);
        expect(clear.filter((name) => matches(name)), `${language}: false alarms`).toEqual([]);
      }
    });
  }

  it('gives each food with the ingredients it was found in', () => {
    expect(findPetFoods(['2 onions', 'onion powder', 'basil pesto', 'rice'], 'dog')).toEqual([
      { food: 'onion', ingredients: ['2 onions', 'onion powder'] },
      { food: 'garlic', ingredients: ['basil pesto'] },
    ]);
  });

  it('warns about tamarind and cream of tartar for dogs only', () => {
    expect(findPetFoods(['tamarind paste'], 'dog').map((hit) => hit.food)).toEqual(['tamarind']);
    expect(findPetFoods(['tamarind paste'], 'cat')).toEqual([]);
  });

  it('asks to check bought products, unless they say they have neither', () => {
    expect(findLabelsToCheck(['chicken stock', 'garlic stock', 'carrots'])).toEqual(['chicken stock']);
    const without = [
      'stock without onion or garlic', 'onion- and garlic-free stock', 'ציר ירקות ללא בצל ושום', 'caldo sin cebolla ni ajo',
      'бульон без лука и чеснока', 'مرق بدون بصل وثوم',
    ];
    expect(findLabelsToCheck(without)).toEqual([]);
    for (const pet of ['dog', 'cat'] as const) expect(findPetFoods(without, pet)).toEqual([]);
  });

  it('lists the foods in a fixed order', () => {
    expect(PET_FOOD_KEYS.slice(0, 2)).toEqual(['onion', 'garlic']);
  });
});
