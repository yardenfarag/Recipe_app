// npx deno test -A --no-lock --config supabase/functions/deno.json supabase/functions/_shared/recipes/enrich/estimatesSweep_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import { FetchError } from '../../core/errors.ts';
import type { EstimatePatch } from './missingEstimates.ts';
import {
  type EstimatesSweepDb,
  type EstimatesSweepRow,
  remainingMissingFields,
  runEstimatesSweep,
} from './estimatesSweep.ts';

const row = (id: string, over: Partial<EstimatesSweepRow> = {}): EstimatesSweepRow => ({
  id,
  title: `Recipe ${id}`,
  servings: 2,
  ingredients: [{ name: 'rice', quantity: 200, unit: 'g' }],
  instructions: [{ step: 1, text: 'Cook' }],
  calories: null,
  estimated_time_minutes: null,
  cost_estimate: '$',
  effort_level: 'Easy',
  tags: ['rice'],
  ...over,
});

const full: EstimatePatch = { calories: 800, calories_reasoning: 'rice', nutrition: null, estimated_time_minutes: 25 };

function fakeDb(rows: EstimatesSweepRow[], options: { changed?: string[] } = {}) {
  const saved: { id: string; patch: EstimatePatch }[] = [];
  const tried: string[] = [];
  const db: EstimatesSweepDb = {
    fetchPending: (limit) => Promise.resolve(rows.slice(0, limit)),
    save: (r, patch) => {
      if (options.changed?.includes(r.id)) return Promise.resolve(false);
      saved.push({ id: r.id, patch });
      return Promise.resolve(true);
    },
    markTried: (id) => {
      tried.push(id);
      return Promise.resolve();
    },
  };
  return { db, saved, tried };
}

const run = (db: EstimatesSweepDb, estimate: Parameters<typeof runEstimatesSweep>[1], stopAt = Infinity) =>
  runEstimatesSweep(db, estimate, { limit: 20, concurrency: 2, stopAt });

Deno.test('asks only for the missing fields and saves what came back', async () => {
  const { db, saved } = fakeDb([row('a'), row('b', { calories: 500 })]);
  const asked: Record<string, string[]> = {};
  const result = await run(db, (r, fields) => {
    asked[r.id] = fields;
    return Promise.resolve({ patch: full, usage: null });
  });
  assertEquals(asked, { a: ['calories', 'estimated_time_minutes'], b: ['estimated_time_minutes'] });
  assertEquals(result.updated, 2);
  assertEquals(saved.map((s) => s.id), ['a', 'b']);
});

Deno.test('a pet treat with no tags is tried once, with no model call', async () => {
  const { db, saved, tried } = fakeDb([row('a', { calories: 800, estimated_time_minutes: 25, tags: [], treat_for: ['dog'] })]);
  const result = await run(db, () => Promise.reject(new Error('not asked')));
  assertEquals([saved.length, tried, result.errors], [0, ['a'], []]);
});

Deno.test('a recipe with no tags gets some, unless the cook removed them', async () => {
  const filled = { calories: 800, estimated_time_minutes: 25, tags: [] };
  const { db, saved, tried } = fakeDb([row('a', filled), row('b', { ...filled, locked_fields: ['tags'] })]);
  const asked: Record<string, string[]> = {};
  await run(db, (r, fields) => {
    asked[r.id] = fields;
    return Promise.resolve({ patch: { tags: ['dinner', 'rice'] }, usage: null });
  });
  assertEquals(asked, { a: ['tags'] });
  assertEquals(saved, [{ id: 'a', patch: { tags: ['dinner', 'rice'] } }]);
  assertEquals(tried, ['b']);
});

Deno.test('0 calories is asked for again and replaced', async () => {
  const { db, saved } = fakeDb([row('a', { calories: 0, estimated_time_minutes: 30 })]);
  const asked: string[][] = [];
  await run(db, (_r, fields) => {
    asked.push(fields);
    return Promise.resolve({ patch: { calories: 1200 }, usage: null });
  });
  assertEquals(asked, [['calories']]);
  assertEquals(saved, [{ id: 'a', patch: { calories: 1200 } }]);
});

Deno.test('1 serving of a big dish gets its servings; an answer of 1 leaves the row as it was', async () => {
  const turkey = row('a', { servings: 1, calories: 8_500, estimated_time_minutes: 240 });
  const shake = row('b', { servings: 1, calories: 1_600, estimated_time_minutes: 5 });
  const { db, saved, tried } = fakeDb([turkey, shake]);
  const asked: Record<string, string[]> = {};
  const result = await run(db, (r, fields) => {
    asked[r.id] = fields;
    return Promise.resolve({ patch: r.id === 'a' ? { servings: 10 } : {}, usage: null });
  });
  assertEquals(asked, { a: ['servings'], b: ['servings'] });
  assertEquals(saved, [{ id: 'a', patch: { servings: 10 } }]);
  assertEquals(tried, ['b']);
  assertEquals(result.unfilled, 1);
});

Deno.test('fields the cook locked are never asked for; a row with only locked gaps is just marked tried', async () => {
  const { db, saved, tried } = fakeDb([
    row('a', { locked_fields: ['calories'] }),
    row('b', { estimated_time_minutes: 10, locked_fields: ['calories'] }),
  ]);
  const asked: string[][] = [];
  const result = await run(db, (_r, fields) => {
    asked.push(fields);
    return Promise.resolve({ patch: { estimated_time_minutes: 30 }, usage: null });
  });
  assertEquals(asked, [['estimated_time_minutes']]);
  assertEquals(saved.map((s) => s.id), ['a']);
  assertEquals(tried, ['b']);
  assertEquals(result.unfilled, 1);
});

Deno.test('a failed call or an empty answer marks the row tried so it is not asked again every run', async () => {
  const { db, saved, tried } = fakeDb([row('a'), row('b'), row('c')], { changed: ['c'] });
  const result = await run(db, (r) =>
    r.id === 'a'
      ? Promise.reject(new Error('timeout'))
      : r.id === 'b'
      ? Promise.resolve({ patch: {}, usage: null })
      : Promise.resolve({ patch: full, usage: null })
  );
  assertEquals(saved, []);
  assertEquals(tried.sort(), ['a', 'b', 'c']);
  assertEquals(result.unfilled, 2);
  assertEquals(result.skipped, 1);
  assertEquals(result.errors, ['a: timeout']);
});

Deno.test('out of credit stops the run and leaves the rest untried', async () => {
  const { db, tried } = fakeDb([row('a'), row('b'), row('c'), row('d')]);
  const result = await run(db, () =>
    Promise.reject(new FetchError('llm', 'OpenRouter error', { status: 402 }))
  );
  assertEquals(tried, []);
  assertEquals(result.deferred, 4);
});

Deno.test('no row starts after the run budget', async () => {
  const { db, saved } = fakeDb([row('a'), row('b'), row('c')]);
  let t = 0;
  const result = await runEstimatesSweep(db, () => Promise.resolve({ patch: full, usage: null }), {
    limit: 20,
    concurrency: 2,
    stopAt: 1,
    now: () => t++,
  });
  assertEquals(saved.map((s) => s.id), ['a', 'b']);
  assertEquals(result.deferred, 1);
});

Deno.test('filled fields come off missing_fields', () => {
  assertEquals(
    remainingMissingFields(['calories', 'estimated_time_minutes', 'ingredients'], { calories: 400 }),
    ['estimated_time_minutes', 'ingredients'],
  );
  assertEquals(remainingMissingFields(null, { calories: 400 }), []);
});
