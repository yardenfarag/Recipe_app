// npx deno test -A --no-lock supabase/functions/_shared/extraction/pageReader_test.ts
//
// Firecrawl's answers, as its API docs describe them (PIN-152).

import { assert, assertEquals, assertRejects } from 'jsr:@std/assert@1';

import { FetchError } from '../core/errors.ts';
import { configuredPageReader, firecrawlReader, landedOnBotWall, looksLikeBlockPage } from './pageReader.ts';

// An address literal, so the public-address check needs no DNS lookup.
const PAGE = 'http://93.184.216.34/recipe';
const RECIPE_PAGE =
  '<html><head><title>Socca</title><script type="application/ld+json">{"@type":"Recipe","name":"Socca"}</script></head><body>Chickpea flour</body></html>';

interface Sent {
  url: string;
  init?: RequestInit;
}

function stubService(status: number, body: unknown): { sent: Sent[]; restore: () => void } {
  const original = globalThis.fetch;
  const sent: Sent[] = [];
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(input), init });
    return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
  }) as typeof fetch;
  return { sent, restore: () => (globalThis.fetch = original) };
}

Deno.test('Firecrawl: asks for the raw HTML and returns it with one credit', async () => {
  const service = stubService(200, {
    success: true,
    data: { rawHtml: RECIPE_PAGE, metadata: { statusCode: 200, sourceURL: PAGE } },
  });
  try {
    const read = await firecrawlReader('fc-test').read(PAGE);
    assertEquals(read.html, RECIPE_PAGE);
    assertEquals(read.siteStatus, 200);
    assertEquals(read.units, 1);
    assert(read.costUsd > 0);

    assertEquals(service.sent[0].url, 'https://api.firecrawl.dev/v2/scrape');
    const body = JSON.parse(String(service.sent[0].init?.body));
    assertEquals(body.url, PAGE);
    assertEquals(body.formats, ['rawHtml']);
    assertEquals(body.onlyMainContent, false);
    assertEquals((service.sent[0].init?.headers as Record<string, string>).Authorization, 'Bearer fc-test');
  } finally {
    service.restore();
  }
});

Deno.test('Firecrawl: a site that refuses it too gives no page, and the credit still counts', async () => {
  const service = stubService(200, {
    success: true,
    data: { rawHtml: '<html><title>403 Forbidden</title></html>', metadata: { statusCode: 403 } },
  });
  try {
    const read = await firecrawlReader('fc-test').read(PAGE);
    assertEquals(read.html, null);
    assertEquals(read.siteStatus, 403);
    assertEquals(read.units, 1);
  } finally {
    service.restore();
  }
});

Deno.test('Firecrawl: a page heavy with scripts is read, and one past the cap is an error', async () => {
  const pageOf = (mb: number) => RECIPE_PAGE + `<script>${'x'.repeat(mb * 1024 * 1024)}</script>`;
  // 10dakot.co.il recipes are 5.3 MB.
  const heavy = stubService(200, { success: true, data: { rawHtml: pageOf(5.5), metadata: { statusCode: 200 } } });
  try {
    const read = await firecrawlReader('fc-test').read(PAGE);
    assert(read.html?.startsWith(RECIPE_PAGE));
  } finally {
    heavy.restore();
  }
  const huge = stubService(200, { success: true, data: { rawHtml: pageOf(9), metadata: { statusCode: 200 } } });
  try {
    await assertRejects(() => firecrawlReader('fc-test').read(PAGE), FetchError, 'too large');
  } finally {
    huge.restore();
  }
});

Deno.test('Firecrawl: out of credits is an error, not a page', async () => {
  const service = stubService(402, { success: false, error: 'Payment Required: Insufficient credits' });
  try {
    const err = await assertRejects(() => firecrawlReader('fc-test').read(PAGE), FetchError);
    assertEquals(err.details?.status, 402);
  } finally {
    service.restore();
  }
});

Deno.test('the service is never asked for a non-public address', async () => {
  const service = stubService(200, { success: true, data: { rawHtml: RECIPE_PAGE } });
  try {
    await assertRejects(() => firecrawlReader('fc-test').read('http://127.0.0.1/admin'), FetchError);
    await assertRejects(() => firecrawlReader('fc-test').read('http://169.254.169.254/'), FetchError);
    assertEquals(service.sent.length, 0);
  } finally {
    service.restore();
  }
});

Deno.test('a bot check that comes back as a normal page counts as blocked', () => {
  assert(looksLikeBlockPage('<html><head><title>Just a moment...</title></head></html>'));
  assert(looksLikeBlockPage('<html><head><title>Access Denied</title></head></html>'));
  assert(looksLikeBlockPage('<html><script src="/cdn-cgi/challenge-platform/h/b/orchestrate"></script></html>'));
  assertEquals(looksLikeBlockPage(RECIPE_PAGE), false);
  assertEquals(looksLikeBlockPage('<html><head><title>Thai red curry</title></head></html>'), false);
});

Deno.test('Radware (mako.co.il) and Imperva block pages count as blocked (PIN-230)', () => {
  assert(looksLikeBlockPage('<html><head><title>Radware Block Page</title></head><body>Incident ID: 1</body></html>'));
  assert(looksLikeBlockPage('<html><head><title>Pardon Our Interruption</title></head><body>Sorry</body></html>'));
  assert(looksLikeBlockPage('<html><body><iframe src="/_Incapsula_Resource?x=1">Request unsuccessful. Incapsula incident ID: 1</iframe></body></html>'));
});

Deno.test('a real page is not a block page because of a script it loads or a word in its title', () => {
  const story = `<p>${'My grandmother made this soup every Friday. '.repeat(80)}</p>`;
  const script =
    '<script src="/cdn-cgi/challenge-platform/h/b/scripts/jsd/main.js"></script><script src="/_Incapsula_Resource?SWJIYLWA=1"></script>';
  assertEquals(looksLikeBlockPage(`<html><head><title>Friday soup</title>${script}</head><body>${story}</body></html>`), false);
  assertEquals(looksLikeBlockPage(`<html><head><title>Just a moment of soup</title></head><body>${story}</body></html>`), false);
  assertEquals(looksLikeBlockPage(`<html><head><title>Friday soup</title>${script}</head><body>2 eggs, 1 onion</body></html>`), false);
  // mako's good pages name the bot check's address too.
  assertEquals(looksLikeBlockPage('<html><script>var h="perfdrive.com, ssc"</script><body>עוגת תפוחים</body></html>'), false);
});

Deno.test('knows when a request ended at a bot check on another address', () => {
  assert(landedOnBotWall('https://validate.perfdrive.com/abc/block?ssa=1'));
  assertEquals(landedOnBotWall('https://www.mako.co.il/food/Recipe-1.htm'), false);
  assertEquals(landedOnBotWall('https://perfdrive.com.example.org/'), false);
  assertEquals(landedOnBotWall(''), false);
});

Deno.test('the fallback is on only when the Firecrawl key is set', () => {
  const env = (vars: Record<string, string>) => (name: string) => vars[name];
  assertEquals(configuredPageReader(env({})), null);
  assertEquals(configuredPageReader(env({ FIRECRAWL_API_KEY: '  ' })), null);
  assertEquals(configuredPageReader(env({ FIRECRAWL_API_KEY: 'fc' }))?.provider, 'firecrawl');
});
