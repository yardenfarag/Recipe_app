import { afterEach, describe, expect, it, vi } from 'vitest';

import { handleSharedCollectionRequest } from './index';
import { COLLECTION_STRINGS, recipeCount, renderSharedCollectionPage, type SharedCollection, sharedCollectionLanguage } from './sharedCollection';
import { PAGE_LANGUAGES } from './strings';

const TOKEN = 'AbCdEfGhIjKlMnOpQrStUv_-';
const env = { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_KEY: 'anon' };
const collection: SharedCollection = {
  name: 'Shabbat <3',
  recipes: [
    { id: 'id-1', title: 'Chicken soup', image_url: 'javascript:alert(1)', source_language: 'en' },
    { id: 'id-2', title: 'חמין', image_url: 'https://cdn.example.com/hamin.webp', estimated_time_minutes: 90, source_language: 'he' },
    { id: 'id-3', title: 'קוגל', source_language: 'he' },
  ],
};

const answer = (status: number, body: unknown) => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};
const get = (path: string, init?: RequestInit) => handleSharedCollectionRequest(new Request(`https://pinch-app.io${path}`, init), env);

afterEach(() => void vi.unstubAllGlobals());

describe('the page of a shared collection', () => {
  it('gives a chat its name, how many recipes, and the first real picture', () => {
    const body = renderSharedCollectionPage(collection, TOKEN);
    expect(body).toContain('<meta property="og:title" content="Shabbat &lt;3 · Pinch" />');
    expect(body).toContain('<meta property="og:description" content="3 recipes · Chicken soup, חמין, קוגל" />');
    expect(body).toContain('<meta property="og:image" content="https://cdn.example.com/hamin.webp" />');
    expect(body).toContain(`<meta property="og:url" content="https://pinch-app.io/c/${TOKEN}" />`);
    expect(body).not.toContain('javascript:alert');
    expect(body).not.toContain('<h1 dir="auto">Shabbat <3');
  });

  it('opens each recipe on the web, and saves all in the app or on the web', () => {
    const body = renderSharedCollectionPage(collection, TOKEN);
    expect(body.match(/<a class="tile card" href="[^"]+"/g)).toEqual(['id-1', 'id-2', 'id-3'].map((id) => `<a class="tile card" href="/app/c/${TOKEN}/${id}"`));
    const saves = body.match(/<a class="btn[^>]*data-save-shared[^>]*>/g)!;
    expect(saves).toHaveLength(2);
    expect(saves[0]).toContain(`href="pinch://c/${TOKEN}?save=1"`);
    expect(saves[1]).toContain(`href="/app/c/${TOKEN}?save=1"`);
    expect(body).toContain('<script src="/track.js" defer></script>');
  });

  it('has nothing to save when every recipe was deleted', () => {
    expect(renderSharedCollectionPage({ name: 'Soups', recipes: [] }, TOKEN)).not.toContain('data-save-shared');
  });

  it('counts in every language, and has every text', () => {
    expect(recipeCount(1, 'en')).toBe('1 recipe');
    expect(recipeCount(12, 'he')).toBe('12 מתכונים');
    expect([1, 3, 5].map((n) => recipeCount(n, 'ru'))).toEqual(['1 рецепт', '3 рецепта', '5 рецептов']);
    for (const lang of PAGE_LANGUAGES) {
      expect(renderSharedCollectionPage(collection, TOKEN, lang)).toContain(COLLECTION_STRINGS[lang].saveAll);
      expect(recipeCount(20, lang)).toContain('20');
    }
  });

  it('is in the language most of the recipes are in, for a chat that asks for none', () => {
    expect(sharedCollectionLanguage(collection)).toBe('he');
    expect(sharedCollectionLanguage({ name: 'x', recipes: [] })).toBeUndefined();
  });
});

describe('the address', () => {
  it('asks the function for the link, and stays out of search and caches', async () => {
    const asked = answer(200, { status: 'ok', collection });
    const response = (await get(`/c/${TOKEN}`))!;
    expect(response.status).toBe(200);
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=60');
    const [url, init] = asked.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://example.supabase.co/functions/v1/collection-share');
    expect(JSON.parse(String(init.body))).toEqual({ action: 'get', token: TOKEN });
  });

  it('says so when the link is gone or could not be read', async () => {
    answer(404, { status: 'failed', code: 'share_not_found' });
    const gone = (await get(`/c/${TOKEN}`))!;
    expect(gone.status).toBe(404);
    expect(await gone.text()).toContain(COLLECTION_STRINGS.en.goneTitle);
    answer(500, {});
    const failed = (await get(`/c/${TOKEN}`))!;
    expect(failed.status).toBe(503);
    expect(failed.headers.get('Cache-Control')).toBe('no-store');
  });

  it('asks nothing for what cannot be a token, and leaves other addresses alone', async () => {
    const asked = answer(200, {});
    expect((await get('/c/no%20token'))!.status).toBe(404);
    expect(await get('/cookbook')).toBeNull();
    expect((await get(`/c/${TOKEN}`, { method: 'POST' }))!.status).toBe(405);
    expect(asked).not.toHaveBeenCalled();
  });
});
