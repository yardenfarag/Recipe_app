import { assertEquals } from 'jsr:@std/assert@1';

import type { CreditReservation } from '../core/quotas.ts';
import type { LlmRecipe } from '../extraction/recipeExtraction.ts';
import type { LlmUsageSnapshot } from '../llm/pricing.ts';
import { EMPTY_ASK_KITCHEN } from './askKitchen.ts';
import { type AskDeps, runAsk } from './askPinch.ts';
import { sanitizeReading } from './askRead.ts';
import type { AskRequest } from './askRequest.ts';
import type { Source } from './askSearch.ts';

const USAGE: LlmUsageSnapshot = { model: 'm', kind: 'k', promptTokenCount: 0, candidatesTokenCount: 0, thoughtsTokenCount: 0, totalTokenCount: 0 };
const RESERVATION = { reservationId: 'r1', replayed: false } as unknown as CreditReservation;
const SOURCE: Source = {
  url: 'https://www.example.co.il/shakshuka',
  host: 'example.co.il',
  israeli: true,
  title: 'Shakshuka',
  rating: { value: 4.8, count: 120 },
  recipe: 'Title: Shakshuka\nIngredients:\neggs\nSteps:\nCook.',
};

const RECIPE = {
  found_recipe: true,
  title: 'Shakshuka',
  source_language: 'en',
  servings: 2,
  ingredients: [{ name: 'eggs', quantity: 4, unit: '' }, { name: 'tomatoes', quantity: 4, unit: '' }],
  instructions: [{ step: 1, text: 'Simmer the tomatoes, then crack in the eggs and cover until set.' }],
  tags: ['israeli'],
} as unknown as LlmRecipe;

const request = (fields: Partial<AskRequest> = {}): AskRequest =>
  ({ ask: 'shakshuka for 2', requestId: 'req-123456', language: 'en', clarification: null, ...fields });

type Calls = { reserve: number; finalize: number; refund: string[]; search: number; write: number; draw: number };

function deps(overrides: Partial<AskDeps> = {}, reading: Record<string, unknown> = { verdict: 'recipe', dish: 'Shakshuka', query: 'shakshuka recipe' }) {
  const calls: Calls = { reserve: 0, finalize: 0, refund: [], search: 0, write: 0, draw: 0 };
  let clock = 0;
  const d: AskDeps = {
    dailyRead: () => Promise.resolve('ok'),
    kitchen: () => Promise.resolve(EMPTY_ASK_KITCHEN),
    read: () => Promise.resolve({ reading: sanitizeReading(reading), usage: USAGE }),
    canStart: () => Promise.resolve({ ok: true, snapshot: null }),
    reserve: () => (calls.reserve++, Promise.resolve({ ok: true as const, reservation: RESERVATION })),
    finalize: () => (calls.finalize++, Promise.resolve(true)),
    refund: (_r, reason) => (calls.refund.push(reason), Promise.resolve(true)),
    snapshot: () => Promise.resolve(null),
    search: () => (calls.search++, Promise.resolve({ sources: [SOURCE], pagesRead: 5, error: null, ms: 700 })),
    write: () => (calls.write++, Promise.resolve({ recipe: RECIPE, usages: [USAGE], problem: null, retried: false })),
    appliances: () => Promise.resolve({ appliances: null, metadata: {} }),
    draw: () => (calls.draw++, Promise.resolve({ url: 'https://img.example/a.jpg', usage: USAGE })),
    now: () => (clock += 1_000),
    ...overrides,
  };
  return { d, calls };
}

Deno.test('a clear ask is searched, written, drawn and charged 1 credit', async () => {
  const { d, calls } = deps();
  const out = await runAsk(request(), d);
  assertEquals(out.httpStatus, 200);
  assertEquals(out.body.tokens_charged, 1);
  const recipe = out.body.recipe as Record<string, unknown>;
  assertEquals(recipe.extraction_source, 'invented');
  assertEquals(recipe.inspired_by, [{ site: 'example.co.il', url: SOURCE.url }]);
  assertEquals(recipe.image_generated, true);
  assertEquals(recipe.treat_for, null);
  assertEquals([calls.reserve, calls.finalize, calls.refund.length], [1, 1, 0]);
  assertEquals(out.log.metadata.credit, 'finalized');
  assertEquals(out.log.metadata.grounded, true);
  assertEquals('ask' in out.log.metadata, false);
});

Deno.test('a failed search still writes the recipe, with no sources', async () => {
  const { d } = deps({ search: () => Promise.resolve({ sources: [], pagesRead: 0, error: 'no_key', ms: 0 }) });
  const out = await runAsk(request(), d);
  assertEquals(out.body.tokens_charged, 1);
  assertEquals((out.body.recipe as Record<string, unknown>).inspired_by, []);
  assertEquals(out.log.metadata.grounded, false);
  assertEquals(out.log.metadata.search_error, 'no_key');
});

Deno.test('a failed drawing keeps the recipe and the charge', async () => {
  const { d, calls } = deps({ draw: () => Promise.resolve({ url: null, usage: null, error: 'timeout' }) });
  const out = await runAsk(request(), d);
  assertEquals(out.body.tokens_charged, 1);
  assertEquals((out.body.recipe as Record<string, unknown>).image_generated, false);
  assertEquals(calls.refund, []);
});

Deno.test('refusals, imports and questions are free and never reserve a credit', async () => {
  for (const [reading, code, status] of [
    [{ verdict: 'refuse', reason: 'not_food' }, 'ask_refused', 'failed'],
    [{ verdict: 'import' }, 'ask_is_import', 'failed'],
    [{ verdict: 'ask', questions: [{ question: 'Meat or dairy?', options: ['Meat', 'Dairy'] }] }, undefined, 'needs_clarification'],
  ] as const) {
    const { d, calls } = deps({}, reading);
    const out = await runAsk(request(), d);
    assertEquals([out.body.status, out.body.code, out.body.tokens_charged], [status, code, 0]);
    assertEquals([calls.reserve, calls.search], [0, 0]);
  }
});

Deno.test('a link alone goes to import before any model call or cap', async () => {
  let read = 0;
  const { d } = deps({ read: () => (read++, Promise.reject(new Error('no'))), dailyRead: () => Promise.reject(new Error('no')) });
  const out = await runAsk(request({ ask: 'https://example.com/r' }), d);
  assertEquals(out.body.code, 'ask_is_import');
  assertEquals(read, 0);
});

Deno.test('no credits and the daily cap stop the ask before the model', async () => {
  let read = 0;
  const noCredits = deps({ canStart: () => Promise.resolve({ ok: false, code: 'insufficient_credits', snapshot: null }), read: () => (read++, Promise.reject(new Error('no'))) });
  assertEquals((await runAsk(request(), noCredits.d)).httpStatus, 402);
  const capped = deps({ dailyRead: () => Promise.resolve('limited'), read: () => (read++, Promise.reject(new Error('no'))) });
  assertEquals((await runAsk(request(), capped.d)).body.code, 'daily_limit');
  assertEquals(read, 0);
});

Deno.test('a reading that fails is a free try-again', async () => {
  const { d, calls } = deps({ read: () => Promise.reject(new Error('timeout')) });
  const out = await runAsk(request(), d);
  assertEquals([out.httpStatus, out.body.code, calls.reserve], [502, 'try_again', 0]);
});

Deno.test('no recipe written, or an error while writing, gives the credit back', async () => {
  const empty = deps({ write: () => Promise.resolve({ recipe: null, usages: [USAGE], problem: null, retried: false }) });
  const out = await runAsk(request(), empty.d);
  assertEquals([out.body.code, out.body.tokens_charged], ['no_recipe', 0]);
  assertEquals(empty.calls.refund, ['no_recipe_written']);

  const thrown = deps({ write: () => Promise.reject(new Error('model down')) });
  const err = await runAsk(request(), thrown.d);
  assertEquals([err.httpStatus, err.body.code], [500, 'try_again']);
  assertEquals(thrown.calls.refund, ['ask_error']);
  assertEquals(thrown.calls.finalize, 0);
});

Deno.test('a treat that still has food bad for its pet is never handed over, and is refunded', async () => {
  const { d, calls } = deps(
    { write: () => Promise.resolve({ recipe: RECIPE, usages: [USAGE], problem: 'garlic', retried: true }) },
    { verdict: 'recipe', dish: 'Dog biscuits', eater: 'dog', query: 'dog biscuits recipe' },
  );
  const out = await runAsk(request({ ask: 'dog biscuits' }), d);
  assertEquals(out.body.code, 'no_recipe');
  assertEquals(calls.refund, ['pet_food_left']);
});

Deno.test('a checked treat is saved for its pet, with no diet tags', async () => {
  const { d } = deps({}, { verdict: 'recipe', dish: 'Cat treats', eater: 'cat', query: 'cat treats recipe' });
  const recipe = (await runAsk(request({ ask: 'cat treats' }), d)).body.recipe as Record<string, unknown>;
  assertEquals(recipe.treat_for, ['cat']);
  assertEquals(recipe.tags, []);
});

Deno.test('a finalize that fails is refunded as after-finalize', async () => {
  const seen: boolean[] = [];
  const { d } = deps({ finalize: () => Promise.resolve(false), refund: (_r, _reason, after) => (seen.push(after === true), Promise.resolve(true)) });
  const out = await runAsk(request(), d);
  assertEquals([out.httpStatus, out.body.code], [500, 'metering_error']);
  assertEquals(seen, [true]);
});

Deno.test('late in the budget there is no second try and no drawing', async () => {
  let clock = 0;
  let noRetry: boolean | undefined;
  const { d, calls } = deps({
    now: () => (clock += 30_000),
    write: (input) => ((noRetry = input.noRetry), Promise.resolve({ recipe: RECIPE, usages: [USAGE], problem: null, retried: false })),
  });
  const out = await runAsk(request(), d);
  assertEquals(noRetry, true);
  assertEquals(calls.draw, 0);
  assertEquals(out.body.tokens_charged, 1);
});
