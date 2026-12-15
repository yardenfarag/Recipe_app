import i18next from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import ar from '../i18n/locales/ar';
import en from '../i18n/locales/en';
import es from '../i18n/locales/es';
import he from '../i18n/locales/he';
import ru from '../i18n/locales/ru';
import { noteAnswerKey, noteChangeText, noteIsInRecipe, noteRemixInstruction, noteToOffer, noteUpdate, noteUpdateSummary, withNoteAnswer } from './noteUpdate';
import type { CulinaryUnitLanguage } from './culinaryUnits';
import type { Ingredient } from '../types/recipe';

const row = (name: string, quantity: number, unit = '', more: Partial<Ingredient> = {}): Ingredient => ({ name, quantity, unit, ...more });
const steps = (...texts: string[]) => texts.map((text, index) => ({ step: index + 1, text }));
const pasta = [row('Garlic', 3, 'cloves'), row('Lemon juice', 2, 'tbsp'), row('Salt', 0, 'to taste'), row('Eggs', 1), row('Penne', 200, 'g')];
const recipe = (cook_note: string, ingredients = pasta, ...texts: string[]) => ({ cook_note, ingredients, instructions: steps(...texts) });

/** The new quantity of the first ingredient, when it can be worked out here. */
function next(note: string, ingredient: Ingredient): number | null {
  const update = noteUpdate(recipe(note, [ingredient]), 'en');
  return update?.kind === 'amounts' ? update.ingredients[0].quantity : null;
}

beforeAll(async () => {
  await i18next.init({
    lng: 'en',
    interpolation: { escapeValue: false },
    resources: { en: { translation: en }, he: { translation: he }, es: { translation: es }, ru: { translation: ru }, ar: { translation: ar } },
  });
});

describe('noteUpdate', () => {
  it('works out the new amount and puts it in the steps too', () => {
    const update = noteUpdate(recipe('less garlic next time', pasta, 'Fry 3 cloves of garlic.', 'Boil 200 g penne.'), 'en');
    expect(update).toMatchObject({ kind: 'amounts', changes: [{ before: pasta[0], after: { quantity: 2, unit: 'cloves' } }] });
    if (update?.kind !== 'amounts') throw new Error('amounts');
    expect(update.ingredients.slice(1)).toEqual(pasta.slice(1));
    expect(update.instructions.map((step) => step.text)).toEqual(['Fry 2 cloves of garlic.', 'Boil 200 g penne.']);
  });

  it('does every wish in the note at once', () => {
    const update = noteUpdate(recipe('Less garlic, more lemon juice', pasta, 'Fry 3 cloves of garlic.', 'Add 2 tbsp lemon juice.'), 'en');
    expect(update).toMatchObject({ kind: 'amounts', ingredients: [{ quantity: 2 }, { quantity: 3 }, {}, {}, {}] });
    if (update?.kind !== 'amounts') throw new Error('amounts');
    expect(update.instructions.map((step) => step.text)).toEqual(['Fry 2 cloves of garlic.', 'Add 3 tbsp lemon juice.']);
  });

  it.each([
    ['kids loved it'],
    ['less time in the oven'],
    ['no more garlic, it was perfect'],
    ['does not need more garlic'],
    // No amount to change, and nothing less than one egg.
    ['less salt'],
    ['fewer eggs'],
    [''],
  ])('offers nothing for "%s"', (note) => {
    expect(noteUpdate(recipe(note, pasta, 'Cook it.'), 'en')).toBeNull();
  });

  it('picks amounts a kitchen can measure, always really less or more', () => {
    expect(next('less garlic', row('garlic', 2, 'cloves'))).toBe(1);
    expect(next('less garlic', row('garlic', 1, 'clove'))).toBeNull();
    expect(next('less garlic', row('garlic cloves', 4))).toBe(3);
    expect(next('less onion', row('onion', 1))).toBe(0.5);
    expect(next('more onion', row('onion', 1))).toBe(1.5);
    expect(next('more eggs', row('eggs', 2))).toBe(3);
    expect(next('less sugar', row('sugar', 1, 'cup'))).toBe(0.67);
    expect(next('less sugar', row('sugar', 200, 'g'))).toBe(135);
    expect(next('less salt', row('salt', 1, 'tsp'))).toBe(0.75);
    expect(next('more oil', row('oil', 1, 'tbsp'))).toBe(1.5);
    expect(next('half the sugar', row('sugar', 200, 'g'))).toBe(100);
    expect(next('double the garlic', row('garlic', 3, 'cloves'))).toBe(6);
  });

  it('keeps grams and spoons in step with the amount', () => {
    const butter = row('Butter', 200, 'g', { metric: { quantity: 200, unit: 'g' }, spoons: { quantity: 1, unit: 'cup' } });
    expect(noteUpdate(recipe('less butter', [butter]), 'en')).toMatchObject({
      ingredients: [{ quantity: 135, metric: { quantity: 135, unit: 'g' }, spoons: { quantity: 0.67, unit: 'cup' } }],
    });
    const eggs = row('Eggs', 2, '', { metric: { quantity: 100, unit: 'g' }, spoons: { quantity: 2, unit: '' } });
    expect(noteUpdate(recipe('fewer eggs', [eggs]), 'en')).toMatchObject({
      ingredients: [{ quantity: 1, metric: { quantity: 50, unit: 'g' }, spoons: { quantity: 1, unit: '' } }],
    });
  });

  it.each([
    ['leaving something out', 'no garlic', pasta, 'Fry 3 cloves of garlic.', 'Make it without garlic'],
    ['steps it can’t rewrite', 'less garlic', pasta, 'Fry two cloves of garlic, add the last one later.', 'Use less garlic'],
    ['two rows of it', 'less garlic', [row('Garlic', 3, 'cloves'), row('Garlic powder', 1, 'tsp')], 'Fry.', 'Use less garlic'],
    ['a number in the name', 'half the garlic', [row('Garlic (about 3 cloves)', 10, 'g')], 'Fry.', 'Use half as much garlic'],
  ])('asks for a remix for %s', (_why, note, ingredients, text, asked) => {
    const update = noteUpdate(recipe(note, ingredients, text), 'en');
    expect(update).toEqual({ kind: 'remix', instruction: `${asked}. Keep the rest of the dish the same` });
  });

  it('sends every wish when one of them needs a remix, with the cook’s allergies', () => {
    const update = noteUpdate(recipe('less garlic, no lemon juice', pasta, 'Fry.'), 'en');
    if (update?.kind !== 'remix') throw new Error('remix');
    expect(noteRemixInstruction(update, 'I am allergic to peanuts')).toBe(
      'Use less garlic. Make it without lemon juice. Keep the rest of the dish the same. I am allergic to peanuts',
    );
  });

  it.each<[CulinaryUnitLanguage, string, Ingredient, string, number, string]>([
    ['en', 'Less garlic next time', row('Garlic', 3, 'cloves'), 'Fry 3 cloves of garlic.', 2, 'Fry 2 cloves of garlic.'],
    ['he', 'פחות שום בפעם הבאה', row('שום כתוש', 3, 'שיני'), 'מטגנים 3 שיני שום.', 2, 'מטגנים 2 שיני שום.'],
    ['es', 'menos ajo', row('Ajo picado', 3, 'dientes'), 'Sofríe 3 dientes de ajo.', 2, 'Sofríe 2 dientes de ajo.'],
    ['ru', 'меньше чеснока', row('Чеснок', 4, 'зубчика'), 'Обжарьте 4 зубчика чеснока.', 3, 'Обжарьте 3 зубчика чеснока.'],
    ['ar', 'ثوم أقل في المرة القادمة', row('ثوم مفروم', 6, 'فصوص'), 'أضف 6 فصوص ثوم.', 4, 'أضف 4 فصوص ثوم.'],
  ])('%s: "%s"', (language, note, ingredient, text, quantity, after) => {
    expect(noteUpdate(recipe(note, [ingredient], text), language)).toMatchObject({
      kind: 'amounts',
      ingredients: [{ quantity }],
      instructions: [{ text: after }],
    });
  });

  it('reads a note in another language than the recipe on screen, for common foods', () => {
    expect(noteUpdate(recipe('פחות שום', pasta, 'Fry 3 cloves of garlic.'), 'en')).toMatchObject({ kind: 'amounts', ingredients: [{ quantity: 2 }, {}, {}, {}, {}] });
  });
});

describe('noteToOffer', () => {
  const offer = (change: Partial<Parameters<typeof noteToOffer>[0]> = {}) =>
    noteToOffer({ recipeId: 'r1', note: 'less garlic', shown: recipe(''), original: null, language: 'en', declined: [], canRemix: true, ...change });
  const original = { title: 'Pasta', servings: 2, ingredients: pasta, instructions: [], from_note: 'Less garlic!' };

  it('is quiet after a no to this note, and offers again for another one', () => {
    const declined = withNoteAnswer([], noteAnswerKey('r1', 'Less garlic'));
    expect(offer()).toMatchObject({ kind: 'amounts' });
    expect(offer({ declined })).toBeNull();
    expect(offer({ declined, recipeId: 'r2' })).not.toBeNull();
    expect(offer({ declined, note: 'even less garlic' })).not.toBeNull();
  });

  it('never halves twice: the recipe already follows this note', () => {
    expect(noteIsInRecipe('less garlic', original)).toBe(true);
    expect(offer({ original })).toBeNull();
    expect(noteIsInRecipe('even less garlic', original)).toBe(false);
    expect(offer({ original, note: 'even less garlic' })).not.toBeNull();
    expect(noteIsInRecipe('less garlic', null)).toBe(false);
    expect(noteIsInRecipe('', original)).toBe(false);
  });

  it('gives a guest only what needs no remix', () => {
    expect(offer({ note: 'no garlic' })).toMatchObject({ kind: 'remix' });
    expect(offer({ note: 'no garlic', canRemix: false })).toBeNull();
    expect(offer({ canRemix: false })).toMatchObject({ kind: 'amounts' });
  });

  it('keeps one answer for each recipe', () => {
    const answers = withNoteAnswer(withNoteAnswer(['r2:less salt'], 'r1:less garlic'), 'r1:no garlic');
    expect(answers).toEqual(['r2:less salt', 'r1:no garlic']);
  });
});

describe('noteChangeText', () => {
  const change = { before: row('garlic, minced', 3, 'cloves'), after: row('garlic, minced', 2, 'cloves') };
  const reading = { system: 'original', units: 'us', language: 'en', ownServings: 4, servings: 4 } as const;

  it('says the exact amounts, at the servings on screen', () => {
    expect(noteChangeText(change, reading, i18next.t)).toBe('Garlic: 2 cloves instead of 3 cloves');
    expect(noteChangeText(change, { ...reading, servings: 8 }, i18next.t)).toBe('Garlic: 4 cloves instead of 6 cloves');
  });

  it('falls back to the recipe’s own servings where rounding hides the change', () => {
    const four = { before: row('Garlic', 4, 'cloves'), after: row('Garlic', 3, 'cloves') };
    expect(noteChangeText(four, { ...reading, servings: 2 }, i18next.t)).toBe('Garlic: 3 cloves instead of 4 cloves (for 4)');
  });

  it('adds to what an earlier adaptation said', () => {
    expect(noteUpdateSummary([change], reading, 'Oat cream instead of cream.', i18next.t)).toBe(
      'Oat cream instead of cream. · Garlic: 2 cloves instead of 3 cloves',
    );
  });

  it.each(['en', 'he', 'es', 'ru', 'ar'])('reads in %s, with mixed directions kept apart', (language) => {
    const line = noteChangeText(change, reading, i18next.getFixedT(language));
    expect(line).toContain('Garlic');
    expect(line).toContain('2 cloves');
    expect(line.includes('⁨')).toBe(language === 'he' || language === 'ar');
  });
});
