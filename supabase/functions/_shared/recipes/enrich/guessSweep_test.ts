import { assertEquals } from 'jsr:@std/assert@1';

import type { AmountGuess } from '../amountGuess.ts';
import { type GuessSweepRow, runGuessSweep } from './guessSweep.ts';

const row = (id: string): GuessSweepRow => ({ id, version: `v-${id}`, title: id, servings: 2, ingredients: [], instructions: [] });
const found = { guesses: new Map<number, AmountGuess>([[0, { metric: { quantity: 1, unit: 'g' }, spoons: { quantity: 1, unit: 'tsp' } }]]), usage: null };
const nothing = { guesses: new Map<number, AmountGuess>(), usage: null };

function db(ids: string[], changed: string[] = []) {
  const saved: [string, number][] = [];
  return {
    saved,
    fetchPending: (limit: number) => Promise.resolve(ids.slice(0, limit).map(row)),
    save: (one: GuessSweepRow, guesses: Map<number, AmountGuess>) => {
      if (changed.includes(one.id)) return Promise.resolve(false);
      saved.push([one.id, guesses.size]);
      return Promise.resolve(true);
    },
  };
}
const options = () => ({ limit: 10, concurrency: 2, stopAt: Date.now() + 10_000 });

Deno.test('every row is marked tried, with or without a guess, also when its call failed', async () => {
  const store = db(['a', 'b', 'c', 'd'], ['d']);
  const result = await runGuessSweep(store, (recipe) => {
    if (recipe.title === 'c') return Promise.reject(new Error('timeout'));
    return Promise.resolve(recipe.title === 'b' ? nothing : found);
  }, options());
  assertEquals(store.saved, [['a', 1], ['b', 0], ['c', 0]]);
  assertEquals([result.updated, result.unfilled, result.skipped, result.errors.length], [1, 2, 1, 1]);
});

Deno.test('out of credit: it stops, and the rows stay due', async () => {
  const store = db(['a', 'b', 'c', 'd']);
  const result = await runGuessSweep(store, () => Promise.reject(new Error('openrouter status=402')), options());
  assertEquals(store.saved, []);
  assertEquals(result.deferred, 4);
});

Deno.test('no time left: nothing is read', async () => {
  const result = await runGuessSweep(db(['a']), () => Promise.resolve(found), { ...options(), stopAt: Date.now() - 1 });
  assertEquals(result.scanned, 0);
});
