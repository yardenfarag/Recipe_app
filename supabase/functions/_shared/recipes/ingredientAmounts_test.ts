import { assert, assertEquals } from 'jsr:@std/assert@1';

import { cleanPart, type DualIngredient, type IngredientAmount, mapDualIngredients } from './ingredientAmounts.ts';

const row = (name: string, quantity: number, unit = ''): DualIngredient => ({ name, quantity, unit });
const shown = (rows: DualIngredient[]) => mapDualIngredients(rows).map((r) => `${r.quantity} ${r.unit} ${r.name}`);

Deno.test('a range split into two rows becomes one row with the lower amount', () => {
  assertEquals(shown([row('בצל גדול', 2, 'בצלים גדולים'), row('בצל גדול', 3, 'בצלים גדולים'), row('כרוב', 0.5, 'ראש')]), [
    '2 בצלים גדולים בצל גדול',
    '0.5 ראש כרוב',
  ]);
  assertEquals(shown([row('Salt', 0.5, 'teaspoon'), row('salt', 1, 'teaspoons')]), ['0.5 teaspoon Salt']);
  assertEquals(shown([row('protein powder', 1, 'scoop'), row('protein powder', 2, 'scoops')]), ['1 scoop protein powder']);
});

Deno.test('the same ingredient in two parts of a recipe keeps both rows', () => {
  const cheesecake = [row('eggs', 2), row('butter', 100, 'g'), row('eggs', 3)];
  assertEquals(mapDualIngredients(cheesecake).length, 3);
  // Neighbours that aren't a range: equal, falling, far apart, another unit, or no amount.
  for (const [first, second] of [
    [row('oil', 1, 'tbsp'), row('oil', 1, 'tbsp')],
    [row('salt', 1, 'tsp'), row('salt', 0.25, 'tsp')],
    [row('milk', 2, 'tbsp'), row('milk', 200, 'tbsp')],
    [row('butter', 100, 'g'), row('butter', 1, 'stick')],
    [row('olive oil', 0), row('olive oil', 3, 'tbsp')],
  ]) {
    assertEquals(mapDualIngredients([first, second]).length, 2);
  }
});

Deno.test('the rest of a range is taken out of the unit', () => {
  const cases: [number, string, string][] = [
    [2, '-3', ''],
    [2, '-3 cloves', 'cloves'],
    [2, '2-3 tbsp', 'tbsp'],
    [1, '–2 cups', 'cups'],
    [0.25, '1/4 - 1/2 tsp', 'tsp'],
    [0.5, '- 1 tsp', 'tsp'],
    [1, '1–1 1/2 teaspoons', 'teaspoons'],
    [10, '-12 Slices', 'Slices'],
    [120, '-150ml', 'ml'],
    [0.333, '- ½ cup', 'cup'],
    [0.25, '-½ teaspoon', 'teaspoon'],
    [1, 'to 1½ pounds', 'pounds'],
    [2, 'to 3 cloves', 'cloves'],
    [1, 'or 2', ''],
    [2, 'или 3 стакана', 'стакана'],
    [2, 'to 2 ½ tablespoons', 'tablespoons'],
    [12, 'à 15 olives', 'olives'],
    [2, 'עד 3 כפות', 'כפות'],
    [4, 'to 6 oz.', 'oz.'],
  ];
  for (const [quantity, unit, expected] of cases) {
    assertEquals(mapDualIngredients([row('x', quantity, unit)])[0].unit, expected, unit);
  }
});

Deno.test('the rest of a range is taken out of the converted amounts too', () => {
  const [pounds] = mapDualIngredients([
    { ...row('beef', 1, 'to 1 1/2 pounds'), metric: { quantity: 0.5, unit: 'kg' }, spoons: { quantity: 1, unit: 'to 1 1/2 pounds' } },
  ]);
  assertEquals(pounds.spoons, { quantity: 1, unit: 'lb' });
});

// PIN-229: how recipes were saved until December 2026, with the amount each one meant.
Deno.test('a fraction split between the quantity and the unit is put back together', () => {
  const cases: [number, string, IngredientAmount | null, IngredientAmount, number, string][] = [
    [3, '3/4 cup', { quantity: 0.75, unit: 'cup' }, { quantity: 60, unit: 'g' }, 0.75, 'cup'],
    [3, '3/4 כוס (150 גרם)', { quantity: 0.75, unit: 'cup' }, { quantity: 150, unit: 'g' }, 0.75, 'כוס (150 גרם)'],
    [1, '1/3 стакана', { quantity: 0.33, unit: 'cup' }, { quantity: 80, unit: 'ml' }, 0.333, 'стакана'],
    [1, '1/2 taza', { quantity: 0.5, unit: 'cup' }, { quantity: 120, unit: 'g' }, 0.5, 'taza'],
    [3, '3/4 de taza', { quantity: 0.75, unit: 'cup' }, { quantity: 107, unit: 'g' }, 0.75, 'taza'],
    [1, '¼ ملعقة صغيرة', { quantity: 0.25, unit: 'tsp' }, { quantity: 1, unit: 'g' }, 0.25, 'ملعقة صغيرة'],
    // Written in another measure: ⅓ cup of butter is 5⅓ tablespoons.
    [1, '1/3 cup', { quantity: 5.33, unit: 'tbsp' }, { quantity: 76, unit: 'g' }, 0.333, 'cup'],
    // The slash went missing, or went alone into the unit.
    [3, '4 cup', { quantity: 0.75, unit: 'cup' }, { quantity: 150, unit: 'g' }, 0.75, 'cup'],
    [1, '4 teaspoon', { quantity: 0.25, unit: 'tsp' }, { quantity: 1.5, unit: 'g' }, 0.25, 'teaspoon'],
    [2, '/3 cups', { quantity: 0.67, unit: 'cup' }, { quantity: 160, unit: 'ml' }, 0.667, 'cups'],
    // The whole amount in the unit, or the start of a range before it.
    [1, '4 Tbsp (or 1/4-1/3 cup)', { quantity: 4, unit: 'tbsp' }, { quantity: 60, unit: 'ml' }, 4, 'Tbsp (or 1/4-1/3 cup)'],
    [2, '4 tbsp', { quantity: 2, unit: 'tbsp' }, { quantity: 30, unit: 'ml' }, 2, 'tbsp'],
    // A real mixed number, split the other way.
    [1, '1/2 cups', { quantity: 1.5, unit: 'cup' }, { quantity: 180, unit: 'g' }, 1.5, 'cups'],
    // Only grams next to a cup: nothing to check against, and the top number is repeated.
    [3, '3/4 cup', null, { quantity: 90, unit: 'g' }, 0.75, 'cup'],
  ];
  for (const [quantity, unit, spoons, metric, expected, expectedUnit] of cases) {
    const [fixed] = mapDualIngredients([{ ...row('x', quantity, unit), metric, ...(spoons ? { spoons } : {}) }]);
    assertEquals([fixed.quantity, fixed.unit], [expected, expectedUnit], `${quantity} ${unit}`);
    if (spoons) assertEquals(fixed.spoons, spoons);
  }
});

Deno.test('a conversion that only copied the split amount is fixed with it', () => {
  const copied = { quantity: 1, unit: '1 lb' };
  const [carrots] = mapDualIngredients([{ ...row('carrots', 1, '1 lb'), metric: { quantity: 454, unit: 'g' }, spoons: copied }]);
  assertEquals([carrots.quantity, carrots.unit, carrots.spoons], [1, 'lb', { quantity: 1, unit: 'lb' }]);
});

Deno.test('a pack size in the unit stays, and so does an amount its conversions disagree with', () => {
  const cases: [number, string, IngredientAmount, IngredientAmount][] = [
    [1, '15-oz can', { quantity: 1, unit: 'can' }, { quantity: 1, unit: 'can' }],
    [2, '14 ounce cans', { quantity: 2, unit: 'can' }, { quantity: 2, unit: 'can' }],
    [1, '12 ounce bag', { quantity: 2, unit: 'cup' }, { quantity: 1, unit: 'package' }],
    [2, '14 g packets', { quantity: 2, unit: 'package' }, { quantity: 28, unit: 'g' }],
    [4, '8 oz', { quantity: 4, unit: '8 oz' }, { quantity: 907, unit: 'g' }],
    [3, '3/4 cup', { quantity: 3.75, unit: 'tbsp' }, { quantity: 450, unit: 'g' }],
  ];
  for (const [quantity, unit, spoons, metric] of cases) {
    const [kept] = mapDualIngredients([{ ...row('x', quantity, unit), metric, spoons }]);
    assertEquals([kept.quantity, kept.unit], [quantity, unit]);
  }
});

Deno.test('a size in the unit that is not a range of the amount stays', () => {
  for (const unit of ['14-16 oz can', 'lb (10–20 lb)', 'cup, plus 1–2 tablespoons', '28-oz can', 'tbsp', 'to taste', 'or more', 'a handful', 'a 400 g can']) {
    assertEquals(mapDualIngredients([row('x', 1, unit)])[0].unit, unit);
  }
});

Deno.test('normalizing twice gives the same rows', () => {
  const once = mapDualIngredients([row('garlic', 3, 'cloves'), row('garlic', 4, 'cloves'), row('lemon', 1, '-2 large')]);
  assertEquals(mapDualIngredients(once), once);
});

const partRow = (part: string | undefined, name: string, quantity = 1, unit = ''): DualIngredient => ({ ...row(name, quantity, unit), ...(part === undefined ? {} : { part }) });
const parts = (rows: DualIngredient[]) => mapDualIngredients(rows).map((r) => `${r.part ?? '-'}: ${r.name}`);

Deno.test('a heading is one clean line of at most 60 characters', () => {
  assertEquals(cleanPart(' For the\n  sauce : '), 'For the sauce');
  assertEquals(cleanPart('לציפוי:'), 'לציפוי');
  assertEquals([cleanPart(''), cleanPart(' : '), cleanPart(undefined), cleanPart(3)], [undefined, undefined, undefined, undefined]);
  assertEquals(cleanPart('a'.repeat(80))?.length, 60);
});

Deno.test('each part is shown once, with its rows together', () => {
  assertEquals(
    parts([partRow('Cabbage', 'oil'), partRow('Chicken', 'chicken'), partRow('Cabbage', 'cabbage'), partRow('Chicken', 'oil')]),
    ['Cabbage: oil', 'Cabbage: cabbage', 'Chicken: chicken', 'Chicken: oil'],
  );
  // A row the model left without a part belongs to the one above it; rows before the first heading stay without.
  assertEquals(parts([partRow('', 'flour'), partRow('Sauce', 'tomato'), partRow('', 'basil')]), ['-: flour', 'Sauce: tomato', 'Sauce: basil']);
});

Deno.test('one heading over the whole list, or none, leaves a plain list', () => {
  for (const rows of [
    [partRow('Ingredients', 'egg'), partRow('Ingredients', 'milk')],
    [partRow('', 'egg'), partRow('', 'milk')],
  ]) {
    const result = mapDualIngredients(rows);
    assertEquals(result.map((r) => r.name), ['egg', 'milk']);
    assert(result.every((r) => !('part' in r)));
  }
});

Deno.test('the last row of one part and the first of the next are never joined as a range', () => {
  assertEquals(
    mapDualIngredients([partRow('Dough', 'flour', 500, 'g'), partRow('Dough', 'salt', 1, 'tsp'), partRow('Filling', 'salt', 2, 'tsp')]).length,
    3,
  );
});
