import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';

import { buildGuessText, guessAmounts, readGuesses, withGuesses } from './guessAmounts.ts';

const recipe = {
  title: 'Hot chocolate',
  servings: 1,
  ingredients: [
    { name: 'milk', quantity: 0, unit: '', part: 'French' },
    { name: 'sugar', quantity: 1, unit: 'tbsp' },
    { name: 'salt', quantity: 0, unit: 'to taste' },
  ],
  instructions: [{ step: 1, text: 'Heat the milk.' }],
};
const amount = (row: number, quantity = 180) => ({ row, metric: { quantity, unit: 'ml' }, spoons: { quantity: 0.75, unit: 'cup' } });

Deno.test('the model sees every row, and which ones have no amount', () => {
  const text = buildGuessText(recipe, [0]);
  assertStringIncludes(text, '1. [French] milk (no amount)');
  assertStringIncludes(text, '2. 1 tbsp sugar\n3. to taste salt\n');
  assertStringIncludes(text, 'Rows to give an amount for: 1');
});

Deno.test('only rows that were asked about, once each, and only usable amounts', () => {
  const guesses = readGuesses({ amounts: [amount(1), amount(1, 500), amount(2), amount(9), null] }, [0]);
  assertEquals([...guesses].map(([row, guess]) => [row, guess.metric.quantity]), [[0, 180]]);
  assertEquals(readGuesses({ amounts: [amount(1, 0)] }, [0]).size, 0);
  assertEquals(readGuesses(null, [0]).size, 0);
});

Deno.test('the source\'s own fields stay as they were', () => {
  const guesses = readGuesses({ amounts: [amount(1)] }, [0]);
  const rows = withGuesses(recipe.ingredients, guesses);
  const { guess: _guess, ...milk } = rows[0];
  assertEquals(milk, recipe.ingredients[0]);
  assertEquals(rows.slice(1), recipe.ingredients.slice(1));
});

Deno.test('nothing blank: no model call', async () => {
  assertEquals(await guessAmounts({ ...recipe, ingredients: recipe.ingredients.slice(1) }), { guesses: new Map(), usage: null });
});
