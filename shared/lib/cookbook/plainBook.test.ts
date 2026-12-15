import { createInstance } from 'i18next';
import { describe, expect, it } from 'vitest';

import en from '../../i18n/locales/en';
import he from '../../i18n/locales/he';
import type { AppLanguageCode } from '../appLanguages';
import type { Recipe } from '../../types/recipe';
import { buildCookbookDocument, type CookbookDocumentOptions } from './cookbookDocument';

/**
 * A book with no name, no notes and no changed recipes is exactly the book Pinch made before it had them (PIN-240).
 * The files were written by the code from before; a change to the book's look on purpose rewrites them (`vitest -u`).
 */

const i18n = createInstance();
void i18n.init({ lng: 'en', resources: { en: { translation: en }, he: { translation: he } }, initAsync: false, interpolation: { escapeValue: false } });

const recipes: Recipe[] = [
  {
    id: 'a',
    title: 'Lemon "Pasta" & cream',
    ingredients: [
      { part: 'For the pasta', name: 'pasta', quantity: 200, unit: 'g' },
      { part: 'For the sauce', name: 'cream', quantity: 1, unit: 'cup' },
    ],
    instructions: [
      { step: 1, text: 'Boil the pasta.' },
      { step: 2, text: 'Stir in the cream.' },
    ],
    servings: 2,
    calories: 900,
    nutrition: { protein_g: 60, carbs_g: 80, fat_g: 36 },
    estimated_time_minutes: 25,
    extraction_status: 'full',
    source_language: 'en',
    platform: 'web',
    original_url: 'https://www.example.com/pasta',
  },
  {
    id: 'b',
    title: 'שקשוקה',
    ingredients: [{ name: 'ביצים', quantity: 4, unit: '' }],
    instructions: [{ step: 1, text: 'לטגן הכול.' }],
    servings: 0,
    extraction_status: 'full',
    source_language: 'he',
  },
];

const build = (language: AppLanguageCode, more: Partial<CookbookDocumentOptions> = {}) =>
  buildCookbookDocument({
    title: language === 'he' ? 'ספר המתכונים שלי' : 'My cookbook',
    recipes,
    images: ['https://cdn.example.com/pasta.jpg', null],
    language,
    measurementSystem: 'original',
    pageSize: 'a4',
    t: i18n.getFixedT(language),
    ...more,
  });

describe('a book with nothing of the cook in it', () => {
  it('is the same as before, in English and in Hebrew', async () => {
    await expect(build('en')).toMatchFileSnapshot('./__fixtures__/plain-book.en.html');
    await expect(build('he')).toMatchFileSnapshot('./__fixtures__/plain-book.he.html');
  });
});
