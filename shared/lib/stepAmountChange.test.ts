import { describe, expect, it } from 'vitest';

import type { CulinaryUnitLanguage } from './culinaryUnits';
import { changeStepAmounts } from './stepAmountChange';
import type { Ingredient } from '../types/recipe';

const row = (name: string, quantity: number, unit: string, more: Partial<Ingredient> = {}): Ingredient => ({ name, quantity, unit, ...more });

/** The step after the first ingredient's amount becomes `next`. Null: it gave up. */
function change(text: string, ingredients: Ingredient[], next: number, language: CulinaryUnitLanguage = 'en', more: Partial<Ingredient> = {}) {
  const steps = changeStepAmounts([{ step: 1, text, timestamp_seconds: 4 }], ingredients, 0, { ...ingredients[0], quantity: next, ...more }, language);
  return steps && steps[0].text;
}

const garlic = [row('Garlic', 3, 'cloves'), row('Olive oil', 2, 'tbsp'), row('Pasta', 200, 'g')];

describe('changeStepAmounts', () => {
  it.each([
    ['Fry 3 cloves of garlic in 2 tbsp olive oil for 2 minutes.', 'Fry 2 cloves of garlic in 2 tbsp olive oil for 2 minutes.'],
    ['Mince the garlic (3 cloves) and boil 200 g pasta.', 'Mince the garlic (2 cloves) and boil 200 g pasta.'],
    ['Crush the 3 cloves, then rest for 3 minutes.', 'Crush the 2 cloves, then rest for 3 minutes.'],
    ['Add the garlic and cook for 3 min.', 'Add the garlic and cook for 3 min.'],
    ['Add half the garlic. Boil 200 g pasta.', 'Add half the garlic. Boil 200 g pasta.'],
    ['Add the garlic with 1 cup of water.', 'Add the garlic with 1 cup of water.'],
  ])('rewrites only the whole amount of that ingredient: "%s"', (before, after) => {
    expect(change(before, garlic, 2)).toBe(after);
  });

  it('keeps the step’s number and timestamp, and the singular right in English', () => {
    const two = [row('Garlic', 2, 'cloves')];
    expect(change('Fry 2 cloves of garlic.', two, 1)).toBe('Fry 1 clove of garlic.');
    expect(change('Chop 2 large onions.', [row('Onions', 2, '')], 1)).toBe('Chop 1 large onion.');
    expect(change('Peel 2 garlic cloves.', [row('garlic cloves', 2, '')], 1)).toBe('Peel 1 garlic clove.');
    const steps = [{ step: 1, text: 'Fry 2 cloves of garlic.', timestamp_seconds: 4 }, { step: 2, text: 'Serve.' }];
    const changed = changeStepAmounts(steps, two, 0, { ...two[0], quantity: 1 }, 'en')!;
    expect(changed[0]).toEqual({ step: 1, text: 'Fry 1 clove of garlic.', timestamp_seconds: 4 });
    expect(changed[1]).toBe(steps[1]);
  });

  it('follows the grams and the spoons of the same ingredient', () => {
    const butter = [row('Butter', 200, 'g', { metric: { quantity: 200, unit: 'g' }, spoons: { quantity: 1, unit: 'cup' } }), row('Sugar', 100, 'g')];
    const next = { metric: { quantity: 135, unit: 'g' }, spoons: { quantity: 0.67, unit: 'cup' } };
    expect(change('Melt 200 g butter with 100 g sugar.', butter, 135, 'en', next)).toBe('Melt 135 g butter with 100 g sugar.');
    expect(change('Melt 1 cup of butter.', butter, 135, 'en', next)).toBe('Melt ⅔ cup of butter.');
  });

  it.each([
    ['a part of it', 'Add 1 clove of garlic, then the rest.'],
    ['a range', 'Fry 2-3 cloves of garlic.'],
    ['a number in words', 'Fry three cloves of garlic.'],
    ['an article', 'Rub with a clove of garlic.'],
    ['a half of something', 'Add half a clove of garlic.'],
    ['an amount of nothing in particular', 'Fry the garlic, then add 1 tbsp and stir.'],
  ])('gives up on %s', (_what, text) => {
    expect(change(text, garlic, 2)).toBeNull();
  });

  it('gives up when two ingredients share the word', () => {
    const pepper = [row('Black pepper', 2, 'tsp'), row('White pepper', 2, 'tsp')];
    expect(change('Add 2 tsp pepper.', pepper, 1.25)).toBeNull();
    expect(change('Add 2 tsp white pepper.', pepper, 1.25)).toBe('Add 2 tsp white pepper.');
  });

  it.each<[CulinaryUnitLanguage, string, Ingredient[], number, string | null]>([
    ['he', 'מטגנים 3 שיני שום ב־2 כפות שמן זית 3 דקות.', [row('שום כתוש', 3, 'שיני'), row('שמן זית', 2, 'כפות')], 2, 'מטגנים 2 שיני שום ב־2 כפות שמן זית 3 דקות.'],
    ['he', 'מוסיפים את השום ומערבבים.', [row('שום', 3, 'שיני')], 2, 'מוסיפים את השום ומערבבים.'],
    ['he', 'מוסיפים שתי שיני שום.', [row('שום', 2, 'שיני')], 1, null],
    ['he', 'ממיסים כף חמאה.', [row('חמאה', 1, 'כף')], 0.5, null],
    ['he', 'מטגנים 2 שיני שום כתושות.', [row('שום', 2, 'שיני')], 1, null],
    ['es', 'Sofríe 3 dientes de ajo con 2 cebollas.', [row('Ajo picado', 3, 'dientes'), row('Cebollas', 2, '')], 2, 'Sofríe 2 dientes de ajo con 2 cebollas.'],
    ['es', 'Añade 2 cucharadas de mantequilla.', [row('Mantequilla', 2, 'cucharadas')], 1, 'Añade 1 cucharada de mantequilla.'],
    ['es', 'Añade dos dientes de ajo.', [row('Ajo', 2, 'dientes')], 1, null],
    ['ru', 'Обжарьте 4 зубчика чеснока 5 минут.', [row('Чеснок', 4, 'зубчика')], 3, 'Обжарьте 3 зубчика чеснока 5 минут.'],
    ['ru', 'Обжарьте 6 зубчиков чеснока.', [row('Чеснок', 6, 'зубчиков')], 4, null],
    ['ru', 'Добавьте 300 г муки.', [row('Мука', 300, 'г')], 200, 'Добавьте 200 г муки.'],
    ['ru', 'Добавьте столовую ложку масла.', [row('Масло', 1, 'ст. л.')], 0.5, null],
    ['ar', 'أضف 6 فصوص ثوم واقلبه 3 دقائق.', [row('ثوم مفروم', 6, 'فصوص')], 4, 'أضف 4 فصوص ثوم واقلبه 3 دقائق.'],
    ['ar', 'أضف فصين من الثوم.', [row('ثوم', 2, 'فص')], 1, null],
    ['ar', 'أضف الثوم وقلّب.', [row('ثوم', 6, 'فصوص')], 4, 'أضف الثوم وقلّب.'],
  ])('%s: "%s"', (language, text, ingredients, next, expected) => {
    expect(change(text, ingredients, next, language)).toBe(expected);
  });
});
