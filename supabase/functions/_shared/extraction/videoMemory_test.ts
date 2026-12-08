// npx deno test -A --no-lock supabase/functions/_shared/extraction/videoMemory_test.ts

import { assert, assertEquals } from 'jsr:@std/assert@1';

import { downloadVideoAsPart } from './videoInput.ts';
import { estimateClipBytes, VideoMemoryBudget, videoMemory } from './videoMemory.ts';

const MB = 1_000_000;

/** Lets pending promise callbacks run. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

Deno.test('estimateClipBytes: from the length, at least 5 MB, never over the cap', () => {
  assertEquals(estimateClipBytes(100, 40 * MB), 30 * MB);
  assertEquals(estimateClipBytes(5, 40 * MB), 5 * MB);
  assertEquals(estimateClipBytes(600, 40 * MB), 40 * MB);
});

Deno.test('estimateClipBytes: the whole cap when the length is unknown', () => {
  assertEquals(estimateClipBytes(undefined, 40 * MB), 40 * MB);
  assertEquals(estimateClipBytes(null, 40 * MB), 40 * MB);
  assertEquals(estimateClipBytes(0, 40 * MB), 40 * MB);
  assertEquals(estimateClipBytes(Number.NaN, 40 * MB), 40 * MB);
});

Deno.test('reserve: clips that fit together are granted at once', async () => {
  const budget = new VideoMemoryBudget(50 * MB);
  const a = await budget.reserve(20 * MB);
  const b = await budget.reserve(25 * MB);
  assert(a && b);
  assertEquals(budget.held, 45 * MB);
  a.release();
  b.release();
  assertEquals(budget.held, 0);
});

Deno.test('reserve: a clip alone always fits, even over the budget', async () => {
  const budget = new VideoMemoryBudget(10 * MB);
  const lease = await budget.reserve(40 * MB);
  assert(lease);
  assertEquals(budget.held, 40 * MB);
  lease.release();
});

Deno.test('reserve: a clip that does not fit waits for a release, then goes', async () => {
  const budget = new VideoMemoryBudget(50 * MB);
  const first = await budget.reserve(30 * MB);
  assert(first);
  let second: Awaited<ReturnType<typeof budget.reserve>> | undefined;
  budget.reserve(30 * MB).then((lease) => (second = lease));
  await tick();
  assertEquals(second, undefined);
  assertEquals(budget.waiting, 1);

  first.release();
  await tick();
  assert(second);
  assertEquals(budget.held, 30 * MB);
  assertEquals(budget.waiting, 0);
  second.release();
});

Deno.test('reserve: waiting clips go in order; a small one does not jump the queue', async () => {
  const budget = new VideoMemoryBudget(50 * MB);
  const first = await budget.reserve(40 * MB);
  assert(first);
  const order: string[] = [];
  const big = budget.reserve(30 * MB).then((lease) => {
    order.push('big');
    return lease;
  });
  const small = budget.reserve(5 * MB).then((lease) => {
    order.push('small');
    return lease;
  });
  await tick();
  // 5 MB would fit next to 40 MB, but the 30 MB clip asked first.
  assertEquals(order, []);

  first.release();
  const [bigLease, smallLease] = await Promise.all([big, small]);
  assertEquals(order, ['big', 'small']);
  bigLease?.release();
  smallLease?.release();
});

Deno.test('reserve: gives up at waitUntil, and the clips behind it may then go', async () => {
  const budget = new VideoMemoryBudget(50 * MB);
  const first = await budget.reserve(30 * MB);
  assert(first);
  const timedOut = budget.reserve(40 * MB, Date.now() + 20);
  let small: Awaited<ReturnType<typeof budget.reserve>> | undefined;
  budget.reserve(10 * MB).then((lease) => (small = lease));
  await tick();
  assertEquals(small, undefined);

  assertEquals(await timedOut, null);
  await tick();
  assert(small);
  assertEquals(budget.held, 40 * MB);
  first.release();
  small.release();
  assertEquals(budget.held, 0);
});

Deno.test('resize: shrinking to the real size lets a waiting clip in', async () => {
  const budget = new VideoMemoryBudget(50 * MB);
  const estimate = await budget.reserve(40 * MB);
  assert(estimate);
  let next: Awaited<ReturnType<typeof budget.reserve>> | undefined;
  budget.reserve(20 * MB).then((lease) => (next = lease));
  await tick();
  assertEquals(next, undefined);

  estimate.resize(24 * MB);
  await tick();
  assert(next);
  assertEquals(estimate.bytes, 24 * MB);
  assertEquals(budget.held, 44 * MB);
  estimate.release();
  next.release();
});

Deno.test('release: twice gives the bytes back once', async () => {
  const budget = new VideoMemoryBudget(50 * MB);
  const a = await budget.reserve(20 * MB);
  const b = await budget.reserve(20 * MB);
  assert(a && b);
  a.release();
  a.release();
  a.resize(30 * MB);
  assertEquals(budget.held, 20 * MB);
  b.release();
});

Deno.test('a lease that is never released frees itself', async () => {
  const budget = new VideoMemoryBudget(50 * MB, 20);
  const lease = await budget.reserve(30 * MB);
  assert(lease);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assertEquals(budget.held, 0);
  assertEquals(lease.bytes, 0);
});

// A public IP literal, so safeFetch needs no DNS lookup.
const CLIP_URL = 'https://93.184.216.34/clip.mp4';

async function withFetch(stub: typeof fetch, run: () => Promise<void>) {
  const real = globalThis.fetch;
  globalThis.fetch = stub;
  try {
    await run();
  } finally {
    globalThis.fetch = real;
  }
}

Deno.test('downloadVideoAsPart: keeps the clip\'s real size in the budget until released', async () => {
  const clip = new Uint8Array(3 * MB);
  await withFetch(
    () => Promise.resolve(new Response(clip, { headers: { 'content-type': 'video/mp4' } })),
    async () => {
      const result = await downloadVideoAsPart(CLIP_URL, { durationSeconds: 60 });
      assert(result.part);
      assertEquals(videoMemory.held, 3 * MB);
      result.lease.release();
      assertEquals(videoMemory.held, 0);
    },
  );
});

Deno.test('downloadVideoAsPart: a failed download gives its room back', async () => {
  await withFetch(
    () => Promise.resolve(new Response('nope', { status: 403 })),
    async () => {
      const result = await downloadVideoAsPart(CLIP_URL, { durationSeconds: 60 });
      assertEquals(result.part, null);
      assertEquals(videoMemory.held, 0);
    },
  );
});

Deno.test('downloadVideoAsPart: busy when no room comes before waitUntil', async () => {
  const hog = await videoMemory.reserve(1_000 * MB);
  assert(hog);
  try {
    const result = await downloadVideoAsPart(CLIP_URL, { durationSeconds: 60, waitUntil: Date.now() + 20 });
    assertEquals(result, { part: null, reason: 'busy' });
  } finally {
    hog.release();
  }
  assertEquals(videoMemory.held, 0);
});
