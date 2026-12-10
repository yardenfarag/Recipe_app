// npx deno test -A --no-lock supabase/functions/_shared/extraction/sources/instagram_retry_test.ts
import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { FakeTime } from 'jsr:@std/testing@1/time';

import { FetchError } from '../../core/errors.ts';
import { fetchInstagramMeta, INSTAGRAM_POST_RETRY_TIMEOUT_MS, INSTAGRAM_POST_TIMEOUT_MS } from './instagram.ts';
import { isScrapeCreatorsTimeout } from './scrapecreators.ts';

const REEL = 'https://www.instagram.com/reel/DAbCdEfGhIj/';

const POST_RESPONSE = {
  data: {
    xdt_shortcode_media: {
      shortcode: 'DAbCdEfGhIj',
      display_url: 'https://example.com/thumb.jpg',
      owner: { username: 'cook', id: '1' },
      edge_media_to_caption: { edges: [{ node: { text: 'Lentil soup: 1 cup lentils' } }] },
    },
  },
};

function abortError(): Error {
  const err = new Error('The signal has been aborted');
  err.name = 'AbortError';
  return err;
}

/**
 * Stubs fetch: ScrapeCreators calls take their outcome from `outcomes` in order; anything else 404s.
 * A number is a delay in ms before the post answers, so the request's timeout decides whether it lands.
 */
function stubScrapeCreators(outcomes: Array<'timeout' | 'ok' | number>) {
  const original = globalThis.fetch;
  Deno.env.set('SCRAPECREATORS_API_KEY', 'test-key');
  let calls = 0;
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith('https://api.scrapecreators.com/v1/instagram/post')) {
      return Promise.resolve(new Response('', { status: 404 }));
    }
    const outcome = outcomes[calls++] ?? 'timeout';
    if (outcome === 'timeout') return Promise.reject(abortError());
    if (typeof outcome === 'number') {
      return new Promise<Response>((resolve, reject) => {
        const timer = setTimeout(() => resolve(new Response(JSON.stringify(POST_RESPONSE), { status: 200 })), outcome);
        init?.signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(abortError());
        });
      });
    }
    return Promise.resolve(new Response(JSON.stringify(POST_RESPONSE), { status: 200 }));
  }) as typeof fetch;
  return {
    calls: () => calls,
    restore: () => {
      globalThis.fetch = original;
    },
  };
}

Deno.test('a ScrapeCreators timeout on the Instagram post call is retried once', async () => {
  const stub = stubScrapeCreators(['timeout', 'ok']);
  try {
    const meta = await fetchInstagramMeta(REEL);
    assertEquals(meta.contentId, 'DAbCdEfGhIj');
    assertEquals(stub.calls(), 2);
  } finally {
    stub.restore();
  }
});

Deno.test('two timeouts in a row on the same URL give up with the timeout error', async () => {
  const stub = stubScrapeCreators(['timeout', 'timeout', 'timeout', 'timeout', 'timeout', 'timeout']);
  try {
    const err = await assertRejects(() => fetchInstagramMeta(REEL), FetchError);
    assertEquals(isScrapeCreatorsTimeout(err), true);
    // One retry, and a timeout is not a reason to move on to the next URL candidate.
    assertEquals(stub.calls(), 2);
  } finally {
    stub.restore();
  }
});

// Reel DNecOflMIxQ (Dec 2026): ScrapeCreators answered in 18-19 s on every try, so two 15 s tries both failed.
Deno.test('a post that takes longer than 15 s still lands on the first try', async () => {
  const stub = stubScrapeCreators([19_000]);
  const fake = new FakeTime();
  try {
    const pending = fetchInstagramMeta(REEL);
    await fake.tickAsync(19_000);
    assertEquals((await pending).contentId, 'DAbCdEfGhIj');
    assertEquals(stub.calls(), 1);
  } finally {
    fake.restore();
    stub.restore();
  }
});

Deno.test('the first try waits 30 s and the retry 15 s, 45 s at most', async () => {
  assertEquals([INSTAGRAM_POST_TIMEOUT_MS, INSTAGRAM_POST_RETRY_TIMEOUT_MS], [30_000, 15_000]);
  const stub = stubScrapeCreators([60_000, 60_000]);
  const fake = new FakeTime();
  try {
    const pending = assertRejects(() => fetchInstagramMeta(REEL), FetchError);
    await fake.tickAsync(29_999);
    assertEquals(stub.calls(), 1);
    await fake.tickAsync(1);
    await fake.runMicrotasks();
    assertEquals(stub.calls(), 2);
    await fake.tickAsync(15_000);
    assertEquals(isScrapeCreatorsTimeout(await pending), true);
  } finally {
    fake.restore();
    stub.restore();
  }
});

Deno.test('isScrapeCreatorsTimeout only matches timeouts', () => {
  assertEquals(isScrapeCreatorsTimeout(new FetchError('x', 'failed', { timedOut: true })), true);
  assertEquals(isScrapeCreatorsTimeout(new FetchError('x', 'failed', { timedOut: false })), false);
  assertEquals(isScrapeCreatorsTimeout(new FetchError('x', 'This post is not publicly accessible')), false);
  assertEquals(isScrapeCreatorsTimeout(new Error('boom')), false);
});
