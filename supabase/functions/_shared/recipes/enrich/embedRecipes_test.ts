import { assertEquals } from 'jsr:@std/assert@1';
import { FetchError } from '../../core/errors.ts';
import { embedBatch, type EmbedDeps, type EmbeddingRow, searchTextOf } from './embedRecipes.ts';

const row = (id: string, over: Partial<EmbeddingRow> = {}): EmbeddingRow => ({
  source: 'recipes',
  id,
  title: `Soup ${id}`,
  ingredients: [{ name: 'lentils', quantity: 200 }],
  instructions: [{ step: 1, text: 'Simmer.' }],
  tags: ['one-pot'],
  text_key: `key-${id}`,
  ...over,
});

/** A model that refuses any call with a text containing `bad`, and a store that keeps what it is given. */
function deps(over: Partial<EmbedDeps> = {}) {
  const calls: string[][] = [];
  const saved: { id: string; text_key: string; embedding: number[] }[] = [];
  const made: EmbedDeps = {
    embed: (texts) => {
      calls.push(texts);
      if (texts.some((text) => text.includes('bad'))) {
        return Promise.reject(new FetchError('test', 'refused', { status: 400 }));
      }
      return Promise.resolve({ vectors: texts.map((text) => [text.length]), tokens: 10, costUsd: 0.001 });
    },
    save: (rows) => {
      saved.push(...rows);
      return Promise.resolve(rows.length);
    },
    ...over,
  };
  return { made, calls, saved };
}

Deno.test('the text is the one the search eval measured', () => {
  assertEquals(searchTextOf(row('1')), 'Soup 1\nlentils\none pot\nSimmer.');
});

Deno.test('odd stored values don’t break the text', () => {
  const odd = row('1', { ingredients: [null, 'x', { name: 5 }, { name: 'egg' }], instructions: null, tags: null });
  assertEquals(searchTextOf(odd), 'Soup 1\negg');
});

Deno.test('stores one vector per recipe, with the text it was made from, twenty at a time', async () => {
  const { made, calls, saved } = deps();
  const result = await embedBatch(Array.from({ length: 45 }, (_, i) => row(`${i}`)), made);
  assertEquals(calls.map((texts) => texts.length), [20, 20, 5]);
  assertEquals([result.stored, result.failed, result.skipped], [45, 0, 0]);
  assertEquals([saved[44].id, saved[44].text_key], ['44', 'key-44']);
  assertEquals(result.usages.length, 3);
  assertEquals([result.usages[0].promptTokenCount, result.usages[0].costUsd], [10, 0.001]);
});

Deno.test('one recipe the provider refuses doesn’t hold back the others', async () => {
  const { made, saved } = deps();
  const result = await embedBatch([row('1'), row('2', { title: 'bad' }), row('3')], made);
  assertEquals(saved.map((r) => r.id), ['1', '3']);
  assertEquals([result.stored, result.failed, result.outOfCredit], [2, 1, false]);
});

Deno.test('out of credit stops the run without asking again', async () => {
  let asked = 0;
  const { made } = deps({
    embed: () => {
      asked += 1;
      return Promise.reject(new FetchError('test', 'no credit', { status: 402 }));
    },
  });
  const result = await embedBatch(Array.from({ length: 45 }, (_, i) => row(`${i}`)), made);
  assertEquals([asked, result.failed, result.outOfCredit], [1, 20, true]);
});

Deno.test('a recipe that changed meanwhile is skipped, and a failed save is counted, not thrown', async () => {
  const changed = await embedBatch([row('1'), row('2')], deps({ save: () => Promise.resolve(1) }).made);
  assertEquals([changed.stored, changed.skipped], [1, 1]);
  const broken = await embedBatch([row('1')], deps({ save: () => Promise.reject(new Error('down')) }).made);
  assertEquals([broken.failed, broken.errors], [1, ['down']]);
  // The call was made, so it is still paid for.
  assertEquals(broken.usages.length, 1);
});

Deno.test('a recipe with nothing in it makes no call', async () => {
  const { made, calls } = deps();
  const empty = row('1', { title: ' ', ingredients: [], instructions: [], tags: [] });
  assertEquals((await embedBatch([empty], made)).skipped, 1);
  assertEquals(calls, []);
});
