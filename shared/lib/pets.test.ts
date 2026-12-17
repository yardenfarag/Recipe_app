import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import en from '../i18n/locales/en';
import { EMPTY_KITCHEN_PROFILE, hasSomethingToFit, kitchenInstruction, kitchenProfileIsEmpty, sanitizeKitchenProfile } from './kitchenProfile';
import { needsFitting } from './madeYours';
import { PET_FOOD_KEYS } from './petFoods';
import { isPetTreat, needsXylitolCheck } from './petTreats';
import { cleanPets, petsNothingFoundFor, petWarning, petWarningLineText, togglePet } from './pets';
import { recipeCardToExtracted, recipeCardToListRecipe } from './recipeCardMap';
import type { RecipeCard } from '../types/recipeCard';

const t = ((key: string, values: Record<string, string> = {}) => {
  const text = key.split('.').reduce<unknown>((at, part) => (at as Record<string, unknown>)[part], en) as string;
  return text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => values[name]);
}) as unknown as TFunction;

describe('the pet warning', () => {
  it('says nothing without a pet, or when nothing was found', () => {
    expect(petWarning(['onion'], undefined)).toBeNull();
    expect(petWarning(['onion'], [])).toBeNull();
    expect(petWarning(['rice', 'carrots'], ['dog', 'cat'])).toBeNull();
  });

  it('shares a line when the foods are the same for both pets', () => {
    const warning = petWarning(['2 onions', 'garlic powder'], ['cat', 'dog']);
    expect(warning?.lines).toEqual([{ pets: ['dog', 'cat'], foods: ['onion', 'garlic'] }]);
    expect(warning?.ingredients).toEqual(['2 onions', 'garlic powder']);
    expect(petWarningLineText(warning!.lines[0], t)).toBe('Not for dogs or cats: onion, garlic');
  });

  it('gives each pet its own line when they differ', () => {
    const lines = petWarning(['onion', 'tamarind paste'], ['dog', 'cat'])!.lines;
    expect(lines.map((line) => petWarningLineText(line, t))).toEqual(['Not for dogs: onion, tamarind', 'Not for cats: onion']);
  });

  it('asks to check a label even when nothing else was found', () => {
    expect(petWarning(['chicken stock'], ['dog'])).toEqual({ lines: [], ingredients: [], checkLabels: ['chicken stock'] });
  });

  it('says nothing was found only when the lists could tell', () => {
    const rice = { names: ['rice', 'carrots'], language: 'en', partial: false };
    expect(petsNothingFoundFor(rice, ['dog'])).toBe('dog');
    expect(petsNothingFoundFor(rice, ['cat', 'dog'])).toBe('both');
    expect(petsNothingFoundFor(rice, undefined)).toBeNull();
    expect(petsNothingFoundFor({ ...rice, names: ['rice', 'onion'] }, ['dog'])).toBeNull();
    expect(petsNothingFoundFor({ ...rice, names: ['rice', 'chicken stock'] }, ['dog'])).toBeNull();
    // Missed details, no ingredients, or a language the lists don't have.
    expect(petsNothingFoundFor({ ...rice, partial: true }, ['dog'])).toBeNull();
    expect(petsNothingFoundFor({ ...rice, names: [] }, ['dog'])).toBeNull();
    expect(petsNothingFoundFor({ ...rice, names: ['Zwiebeln'], language: 'de' }, ['dog'])).toBeNull();
    expect(petsNothingFoundFor({ ...rice, language: null }, ['dog'])).toBeNull();
  });

  it('never says safe, in any of its words', () => {
    expect(JSON.stringify({ ...en.pets, ...en.petTreats })).not.toMatch(/\bsafe/i);
    for (const food of PET_FOOD_KEYS) expect(en.pets.foods[food], food).toBeTruthy();
  });
});

describe('pets in the kitchen profile', () => {
  it('keeps only known pets, once, and leaves the field out when there are none', () => {
    expect(cleanPets(['cat', 'dog', 'cat', 'parrot', 3])).toEqual(['dog', 'cat']);
    expect(sanitizeKitchenProfile({ pets: ['cat'] }).pets).toEqual(['cat']);
    expect('pets' in sanitizeKitchenProfile({ pets: [] })).toBe(false);
    expect(togglePet(undefined, 'dog')).toEqual(['dog']);
    expect(togglePet(['dog', 'cat'], 'dog')).toEqual(['cat']);
  });

  it('never changes the cook\'s own recipes', () => {
    const profile = { ...EMPTY_KITCHEN_PROFILE, pets: ['dog' as const], autoApplyOnExtract: true };
    expect(kitchenInstruction(profile)).toBeNull();
    expect(hasSomethingToFit(profile)).toBe(false);
    expect(needsFitting(profile, { ingredients: [{ name: 'onion', quantity: 1, unit: '' }], diets: ['vegan'] } as never)).toBe(false);
    expect(kitchenProfileIsEmpty({ ...EMPTY_KITCHEN_PROFILE, pets: ['dog'] })).toBe(false);
  });
});

describe('pet treats', () => {
  it('knows a treat, and reminds about xylitol only where it matters', () => {
    expect(isPetTreat({ treat_for: ['dog'] })).toBe(true);
    expect(isPetTreat({ treat_for: [] })).toBe(false);
    expect(isPetTreat({})).toBe(false);
    const peanut = [{ name: 'natural peanut butter' }];
    expect(needsXylitolCheck({ treat_for: ['dog'], ingredients: peanut })).toBe(true);
    expect(needsXylitolCheck({ treat_for: ['dog'], ingredients: [{ name: 'xylitol-free peanut butter' }] })).toBe(false);
    expect(needsXylitolCheck({ ingredients: peanut })).toBe(false);
  });
});

describe('a treat from the Hub (PIN-243)', () => {
  it('keeps who it is for on its page and into the Library', () => {
    const card = { id: 'c1', title: 'Oat bones', servings: 12, treat_for: ['dog'] } as RecipeCard;
    expect(recipeCardToExtracted(card).treat_for).toEqual(['dog']);
    expect(recipeCardToListRecipe(card).treat_for).toEqual(['dog']);
    expect(recipeCardToListRecipe({ ...card, treat_for: null })).not.toHaveProperty('treat_for');
  });
});
