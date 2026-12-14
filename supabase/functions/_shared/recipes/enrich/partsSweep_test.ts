// npx deno test -A --no-lock --config supabase/functions/deno.json supabase/functions/_shared/recipes/enrich/partsSweep_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import { FetchError } from '../../core/errors.ts';
import { type PartsSweepDb, type PartsSweepRow, runPartsSweep } from './partsSweep.ts';
import type { WorkedOutParts } from './workOutParts.ts';

const row = (id: string, names = ['oil', 'cabbage', 'oil']): PartsSweepRow => ({
  source: 'card',
  id,
  title: id,
  ingredients: names.map((name) => ({ name, quantity: 1, unit: 'tbsp' })),
  instructions: [],
});
const worked: WorkedOutParts = { order: [0, 1, 2], parts: ['A', 'A', 'B'], translations: {} };

function fakeDb(rows: PartsSweepRow[], changed: string[] = []) {
  const calls = { saved: [] as string[], removed: [] as string[], failed: [] as string[] };
  const db: PartsSweepDb = {
    fetchQueued: (limit) => Promise.resolve(rows.slice(0, limit)),
    save: (r) => {
      if (changed.includes(r.id)) return Promise.resolve(false);
      calls.saved.push(r.id);
      return Promise.resolve(true);
    },
    removeFromQueue: (r) => Promise.resolve(void calls.removed.push(r.id)),
    countFailure: (r) => Promise.resolve(void calls.failed.push(r.id)),
  };
  return { db, calls };
}

const run = (db: PartsSweepDb, work: Parameters<typeof runPartsSweep>[1], stopAt = Infinity) =>
  runPartsSweep(db, work, { limit: 20, concurrency: 1, stopAt });

Deno.test('saves the headings, and takes a recipe that needs none off the queue', async () => {
  const { db, calls } = fakeDb([row('a'), row('b'), row('edited', ['oil', 'cabbage'])]);
  const asked: string[] = [];
  const result = await run(db, (r) => {
    asked.push(r.id);
    return Promise.resolve({ parts: r.id === 'a' ? worked : null, usage: null });
  });
  assertEquals(asked, ['a', 'b']);
  assertEquals(calls, { saved: ['a'], removed: ['a', 'b', 'edited'], failed: [] });
  assertEquals([result.updated, result.withoutParts], [1, 2]);
});

Deno.test('a recipe the cook changed meanwhile is tried again later', async () => {
  const { db, calls } = fakeDb([row('a')], ['a']);
  const result = await run(db, () => Promise.resolve({ parts: worked, usage: null }));
  assertEquals(calls, { saved: [], removed: [], failed: ['a'] });
  assertEquals(result.skipped, 1);
});

Deno.test('a failed call is counted and the rest go on', async () => {
  const { db, calls } = fakeDb([row('a'), row('b')]);
  const result = await run(db, (r) => r.id === 'a' ? Promise.reject(new Error('timeout')) : Promise.resolve({ parts: worked, usage: null }));
  assertEquals(calls, { saved: ['b'], removed: ['b'], failed: ['a'] });
  assertEquals([result.failed, result.updated], [1, 1]);
});

Deno.test('out of credit or out of time leaves the rest for later', async () => {
  const broke = fakeDb([row('a'), row('b')]);
  const result = await run(broke.db, () => Promise.reject(new FetchError('llm', 'no credit', { status: 402 })));
  assertEquals(broke.calls, { saved: [], removed: [], failed: [] });
  assertEquals(result.deferred, 2);

  const late = fakeDb([row('a')]);
  assertEquals((await run(late.db, () => Promise.resolve({ parts: worked, usage: null }), 0)).deferred, 1);
});
