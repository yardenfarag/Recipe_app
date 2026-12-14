import { assertEquals } from 'jsr:@std/assert@1';

import { type DualIngredient, mapDualIngredients } from './ingredientAmounts.ts';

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
    [1, 'to 3 tablespoons', 'tablespoons'],
    [2, 'to 2 ½ tablespoons', 'tablespoons'],
    [0.5, 'to ¾ teaspoon', 'teaspoon'],
    [1, 'to 1½ pounds', 'pounds'],
    [1, 'or 2 cans', 'cans'],
    [1, 'or 2', ''],
    [12, 'à 15 olives', 'olives'],
    [2, 'עד 3 כפות', 'כפות'],
    [4, 'to 6 oz.', 'oz.'],
  ];
  for (const [quantity, unit, expected] of cases) {
    assertEquals(mapDualIngredients([row('x', quantity, unit)])[0].unit, expected, unit);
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
