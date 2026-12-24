import { assertEquals } from 'jsr:@std/assert@1';

import { blankAmountRows, readAmountGuess, withGuessesByRow, withGuessesFrom } from './amountGuess.ts';

const guess = { metric: { quantity: 180, unit: 'ml' }, spoons: { quantity: 0.75, unit: 'cup' } };
const milk = { name: 'Milk', quantity: 0, unit: '', guess };

Deno.test('a guess needs a metric amount, in units the apps can show', () => {
  assertEquals(readAmountGuess(guess), guess);
  assertEquals(readAmountGuess({ ...guess, spoons: { quantity: 1, unit: 'cups' } })?.spoons.unit, 'cup');
  for (const metric of [undefined, { quantity: 0, unit: 'ml' }, { quantity: -5, unit: 'g' }, { quantity: 6, unit: 'oz' }, { quantity: 1e9, unit: 'g' }]) {
    assertEquals(readAmountGuess({ ...guess, metric }), null, JSON.stringify(metric));
  }
});

Deno.test('food that is weighed keeps its grams when the other side is no use', () => {
  const metric = { quantity: 450, unit: 'g' };
  for (const spoons of [{ quantity: 1, unit: 'lb' }, metric, { quantity: 2, unit: 'servings' }, undefined]) {
    assertEquals(readAmountGuess({ metric, spoons }), { metric, spoons: metric }, JSON.stringify(spoons));
  }
  // And it is still a guess when it is read again from the recipe.
  assertEquals(blankAmountRows([{ name: 'shrimp', quantity: 0, unit: '', guess: { metric, spoons: metric } }]), []);
});

Deno.test('blank rows: no amount of any kind, not "to taste", no guess yet', () => {
  assertEquals(
    blankAmountRows([
      { name: 'cocoa', quantity: 0, unit: '' },
      { name: 'sugar', quantity: 2, unit: 'tbsp' },
      { name: 'cream', quantity: 0, unit: '', metric: { quantity: 60, unit: 'ml' } },
      { name: 'salt', quantity: 0, unit: 'to taste' },
      { name: 'מלח', quantity: 0, unit: 'לפי הטעם' },
      milk,
      { name: ' ', quantity: 0, unit: '' },
      { name: 'vanilla', unit: 'splash' },
    ]),
    [0, 7],
  );
  assertEquals(blankAmountRows(null), []);
});

Deno.test('a rewritten recipe keeps the guesses of what it kept, for its servings', () => {
  const [kept, stated, fresh] = withGuessesFrom(
    [{ name: 'milk ', quantity: 0, unit: '' }, { name: 'milk', quantity: 100, unit: 'ml' }, { name: 'oat cream', quantity: 0, unit: '' }],
    2,
    { ingredients: [milk], servings: 1 },
  );
  assertEquals(kept.guess, { metric: { quantity: 360, unit: 'ml' }, spoons: { quantity: 1.5, unit: 'cup' } });
  assertEquals([stated.guess, fresh.guess], [undefined, undefined]);
});

Deno.test('an ingredient in two parts gets the guess of its own part', () => {
  const small = { metric: { quantity: 10, unit: 'ml' }, spoons: { quantity: 2, unit: 'tsp' } };
  const rows = withGuessesFrom(
    [{ name: 'milk', part: 'Matcha', quantity: 0, unit: '' }, { name: 'milk', part: 'French', quantity: 0, unit: '' }],
    1,
    { ingredients: [{ ...milk, part: 'French' }, { ...milk, part: 'Matcha', guess: small }], servings: 1 },
  );
  assertEquals(rows.map((row) => row.guess), [small, guess]);
});

Deno.test('a translation takes the guesses by row, and only when the rows match', () => {
  const hebrew = [{ name: 'חלב', quantity: 0, unit: '' }];
  assertEquals(withGuessesByRow(hebrew, [milk]), [{ ...hebrew[0], guess }]);
  assertEquals(withGuessesByRow(hebrew, [milk, milk]), hebrew);
  assertEquals(withGuessesByRow(null, [milk]), null);
});
