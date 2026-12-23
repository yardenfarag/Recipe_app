// npx deno test -A --no-lock supabase/functions/_shared/extraction/sources/instagramAgeRestricted_test.ts
import { assertEquals, assertRejects } from 'jsr:@std/assert@1';

import { FetchError } from '../../core/errors.ts';
import { fetchErrorInfo } from '../fetchErrorMessage.ts';
import { fetchInstagramMeta } from './instagram.ts';

const REEL = 'https://www.instagram.com/reel/DAbCdEfGhIj/';

/** Runs an import against ScrapeCreators answering 403 with `body`; returns the failure code and the calls made. */
async function importRefusedWith(body: Record<string, unknown>): Promise<{ code: string; calls: number }> {
  const original = globalThis.fetch;
  Deno.env.set('SCRAPECREATORS_API_KEY', 'test-key');
  let calls = 0;
  globalThis.fetch = (() => {
    calls++;
    return Promise.resolve(new Response(JSON.stringify(body), { status: 403 }));
  }) as typeof fetch;
  try {
    const err = await assertRejects(() => fetchInstagramMeta(REEL), FetchError);
    return { code: fetchErrorInfo(err, 'instagram').code, calls };
  } finally {
    globalThis.fetch = original;
  }
}

// The real answer for a reel five tries failed on (Dec 2026): the reason is only in `message`.
Deno.test('an age-restricted reel gets its own code, after one call', async () => {
  const result = await importRefusedWith({
    success: true,
    credits_charged: 0,
    error: 'forbidden',
    errorStatus: 403,
    message: "Shoot it looks like the post is age restricted :( We only scrape public data, so we sadly can't scrape this :(",
  });
  assertEquals(result, { code: 'instagram_age_restricted', calls: 1 });
});

Deno.test('any other refusal keeps the general code', async () => {
  const result = await importRefusedWith({ error: 'forbidden', message: 'Access denied' });
  assertEquals(result.code, 'source_unavailable');
});
