// npx deno test -A --no-lock supabase/functions/_shared/extraction/stepTimings_test.ts

import { assertEquals, assertRejects } from 'jsr:@std/assert@1';

import { createStepTimer } from './stepTimings.ts';

/** A clock the test moves by hand. */
function clock() {
  let at = 1_000;
  return { now: () => at, tick: (ms: number) => (at += ms) };
}

Deno.test('a timed step records how long its work took', async () => {
  const { now, tick } = clock();
  const timer = createStepTimer(now);
  const value = await timer.time('scrape_ms', () => {
    tick(3_200);
    return Promise.resolve('meta');
  });
  assertEquals(value, 'meta');
  assertEquals(timer.metadata(), { timings: { scrape_ms: 3_200 } });
});

Deno.test('a step that throws is still timed', async () => {
  const { now, tick } = clock();
  const timer = createStepTimer(now);
  await assertRejects(() =>
    timer.time('scrape_ms', () => {
      tick(15_000);
      return Promise.reject(new Error('timed out'));
    })
  );
  assertEquals(timer.metadata(), { timings: { scrape_ms: 15_000 } });
});

Deno.test('a step that runs twice adds up, and times from elsewhere are merged in', () => {
  const timer = createStepTimer();
  timer.set('checks_ms', 120);
  timer.set('checks_ms', 80.4);
  timer.merge({ text_ms: 5_400, video_ms: 31_000 });
  assertEquals(timer.metadata(), { timings: { checks_ms: 200, text_ms: 5_400, video_ms: 31_000 } });
});

Deno.test('anything that is not a time is left out', () => {
  const timer = createStepTimer();
  timer.set('route_ms', undefined);
  timer.set('route_ms', null);
  timer.set('route_ms', Number.NaN);
  timer.set('route_ms', -5);
  timer.merge(null);
  assertEquals(timer.metadata(), {});
});
