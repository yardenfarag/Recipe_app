import { assertEquals } from 'jsr:@std/assert@1';

import type { Db } from '../core/supabaseAdmin.ts';
import { usualIngredientNames } from './ingredientBank.ts';

type Answer = { data: { line: number; usual_name: string }[] | null; error: { message: string } | null };

/** A client whose only call is the bank's lookup. */
function bank(answer: Answer | Error) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const db = {
    rpc: (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      return { abortSignal: () => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)) };
    },
  } as unknown as Db;
  return { db, calls };
}

const soup = {
  targetLanguage: 'ru' as const,
  title: 'מרק',
  ingredients: [{ name: 'מלח', quantity: 1, unit: 'כפית', metric: { quantity: 6, unit: 'g' } }, { name: 'עדשים', quantity: 2, unit: 'כוסות' }],
  instructions: [{ step: 1, text: 'מבשלים.' }],
};

Deno.test('usual names come back by the ingredient’s index, looked up in the recipe’s own language', async () => {
  const { db, calls } = bank({ data: [{ line: 1, usual_name: 'чечевицы' }], error: null });
  assertEquals([...await usualIngredientNames(db, soup)], [[1, 'чечевицы']]);
  assertEquals(calls, [{
    fn: 'usual_ingredient_names',
    args: {
      p_source_language: 'he',
      p_language: 'ru',
      p_ingredients: [{ name: 'מלח', quantity: 1, unit: 'כפית' }, { name: 'עדשים', quantity: 2, unit: 'כוסות' }],
    },
  }]);
});

Deno.test('a failed or late lookup never stops the translation: no hints', async () => {
  assertEquals((await usualIngredientNames(bank({ data: null, error: { message: 'down' } }).db, soup)).size, 0);
  assertEquals((await usualIngredientNames(bank(new Error('timed out')).db, soup)).size, 0);
});

Deno.test('a language the bank doesn’t hold, or no ingredients: no lookup', async () => {
  const { db, calls } = bank({ data: [], error: null });
  await usualIngredientNames(db, { ...soup, targetLanguage: 'de' });
  await usualIngredientNames(db, { ...soup, ingredients: [] });
  assertEquals(calls, []);
});
