import { assertEquals } from 'jsr:@std/assert@1';

import { withoutRepeatedUnit } from './repeatedUnit.ts';

const shown = (quantity: number, unit: string, name: string) => {
  const row = withoutRepeatedUnit({ quantity, unit, name });
  return [row.quantity, row.unit, row.name].filter((part) => part !== '').join(' ');
};

// Rows from Hub cards (December 2026), as they were saved.
Deno.test('a counted thing is named once', () => {
  assertEquals(shown(2, 'eggs', 'eggs'), '2 eggs');
  assertEquals(shown(3, 'ביצים', 'ביצים'), '3 ביצים');
  assertEquals(shown(8, 'huevos', 'huevos'), '8 huevos');
  assertEquals(shown(2, 'large', 'large eggs'), '2 large eggs');
  assertEquals(shown(1, 'גדול', 'בצל גדול קצוץ דק דק'), '1 בצל גדול קצוץ דק דק');
  assertEquals(shown(0.5, 'onion', 'small red onion'), '0.5 small red onion');
  assertEquals(shown(1, 'shallot', 'organic shallots'), '1 organic shallots');
  assertEquals(shown(1, 'tomato', 'tomatoes diced'), '1 tomatoes diced');
  assertEquals(shown(2, 'leaves', 'bay leaves'), '2 bay leaves');
  assertEquals(shown(2, 'onions', 'onions, cut into wedges'), '2 onions, cut into wedges');
  assertEquals(shown(2, 'cloves', 'cloves (optional)'), '2 cloves (optional)');
});

Deno.test('a real unit stays, and leaves the name', () => {
  assertEquals(shown(4, 'cloves', 'garlic cloves, minced'), '4 cloves garlic, minced');
  assertEquals(shown(3, 'clove', 'garlic cloves (small)'), '3 clove garlic (small)');
  assertEquals(shown(3, 'Cloves', 'Cloves of garlic, minced'), '3 Cloves garlic, minced');
  assertEquals(shown(2, 'שיני', 'שיני שום כתושות (בורגול)'), '2 שיני שום כתושות (בורגול)');
  assertEquals(shown(2, 'dientes', 'dientes de ajo'), '2 dientes ajo');
  assertEquals(shown(4, 'gousses', "gousses d'ail"), '4 gousses ail');
  assertEquals(shown(10, 'slices', 'bread slices'), '10 slices bread');
});

Deno.test('the juice of a fruit still says so', () => {
  assertEquals(shown(1, 'lemon', 'lemon juice'), '1 lemon, juice');
  assertEquals(shown(1, 'lime', 'lime zest and juice (dressing)'), '1 lime, zest and juice (dressing)');
  assertEquals(shown(1, 'lemon', 'lemon, juiced'), '1 lemon, juiced');
  assertEquals(shown(0.5, 'citron vert', 'jus de citron vert'), '0.5 citron vert jus de citron vert');
  const measured = { quantity: 1, unit: 'lemon', name: 'lemon juice', spoons: { quantity: 3, unit: 'tbsp' } };
  assertEquals(withoutRepeatedUnit(measured), measured);
});

Deno.test('the converted amounts lose the repeated word too, and keep a measure', () => {
  const row = withoutRepeatedUnit({
    quantity: 2,
    unit: 'chicken breasts',
    name: 'chicken breasts, cooked',
    metric: { quantity: 300, unit: 'g' },
    spoons: { quantity: 2, unit: 'chicken breast' },
  });
  assertEquals([row.unit, row.metric, row.spoons], ['', { quantity: 300, unit: 'g' }, { quantity: 2, unit: '' }]);
});

Deno.test('a unit that repeats nothing is left alone', () => {
  for (const [quantity, unit, name] of [
    [1, 'cup', 'lentils, about 2 cups cooked'],
    [2, 'g', 'granulated sugar'],
    [1, 'can', 'chickpeas (15 oz. can, drained)'],
    [1, 'can', 'chickpeas, drained, 15-oz can'],
    [1, 'lata', 'elote amarillo en lata'],
    [0, 'to taste', 'salt to taste'],
    [2, 'cloves', 'garlic'],
    [3, '', 'eggs'],
    [1, 'ham', 'hamburger bun'],
  ] as const) {
    const row = { quantity, unit, name };
    assertEquals(withoutRepeatedUnit(row), row, name);
  }
});

Deno.test('cleaning twice changes nothing more', () => {
  for (const [unit, name] of [['cloves', 'garlic cloves'], ['lemon', 'lemon juice'], ['eggs', 'large eggs']]) {
    const once = withoutRepeatedUnit({ quantity: 2, unit, name });
    assertEquals(withoutRepeatedUnit(once), once);
  }
});

Deno.test('the heading an ingredient is listed under is kept', () => {
  assertEquals(withoutRepeatedUnit({ part: 'For the sauce', quantity: 2, unit: 'eggs', name: 'eggs' }), {
    part: 'For the sauce',
    quantity: 2,
    unit: '',
    name: 'eggs',
  });
});
