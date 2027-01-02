import { afterEach, describe, expect, it, vi } from 'vitest';

import { INDEXNOW_KEY as SITE_INDEXNOW_KEY } from '../../../scripts/indexnow.mjs';
import { idRangeForSlug, INDEXNOW_KEY, isCompleteTranslation, isIndexable, recipeSitemap, submitChangedRecipes } from './hub';
import worker, { handleHubRequest, handleSitemapRequest } from './index';
import { type HubRecipe, renderHubPage, type RecipeTranslation } from './render';
import { originalLanguage, recipeVersions } from './versions';

const env = { SUPABASE_URL: 'https://example.supabase.co/', SUPABASE_KEY: 'sb_publishable_test' };
const CARD_ID = '16dcf08b-fa53-4a1b-9c2d-0e1f2a3b4c5d';
const SLUG = 'honey-butter-cornbread-16dcf08bfa53';

const card: HubRecipe = {
  id: CARD_ID,
  public_slug: SLUG,
  title: 'Honey <Butter> Cornbread',
  platform: 'tiktok',
  original_url: 'https://www.tiktok.com/@cook/video/123',
  image_url: 'https://cdn.example.com/cornbread.jpg',
  servings: 2,
  estimated_time_minutes: 15,
  ingredients: [
    { name: 'cornmeal', quantity: 200, unit: 'g' },
    { name: 'honey', quantity: 0.333, unit: 'cup' },
    { name: 'salt', quantity: 0, unit: '' },
  ],
  instructions: [
    { step: 2, text: 'Bake.' },
    { step: 1, text: 'Mix.' },
  ],
  extraction_status: 'full',
  source_language: 'en',
  created_at: '2026-11-02T10:00:00Z',
  updated_at: '2026-11-10T08:30:00Z',
};

const hebrew: RecipeTranslation = {
  title: 'לחם תירס בחמאה ודבש',
  ingredients: [
    { name: 'קמח תירס', quantity: 200, unit: 'g' },
    { name: 'דבש', quantity: 0.333, unit: 'cup' },
    { name: 'מלח', quantity: 0, unit: '' },
  ],
  instructions: [
    { step: 1, text: 'מערבבים.' },
    { step: 2, text: 'אופים.' },
  ],
};
const translated: HubRecipe = {
  ...card,
  translations: [{ language_code: 'he' }, { language_code: 'ru' }],
  translation: [hebrew],
};

function mockSupabase(status: number, body: unknown) {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('hub rules', () => {
  it('turns a slug into the id range its 12 hex digits stand for', () => {
    expect(idRangeForSlug(SLUG)).toEqual({
      from: '16dcf08b-fa53-0000-0000-000000000000',
      to: '16dcf08b-fa53-ffff-ffff-ffffffffffff',
    });
    expect(idRangeForSlug('c160897a0a21')).not.toBeNull();
    expect(idRangeForSlug('cornbread')).toBeNull();
    expect(idRangeForSlug('x-16dcf08bfa5')).toBeNull();
    expect(idRangeForSlug('<script>-16dcf08bfa53')).toBeNull();
  });

  it('keeps thin recipes out of search', () => {
    expect(isIndexable(card)).toBe(true);
    expect(isIndexable({ ...card, extraction_status: 'partial' })).toBe(false);
    expect(isIndexable({ ...card, instructions: [] })).toBe(false);
    expect(isIndexable({ ...card, ingredients: [{ name: 'flour' }, { name: 'milk' }] })).toBe(false);
    expect(isIndexable({ ...card, ingredients: [{ name: 'a' }, { name: 'b' }, { name: ' ' }] })).toBe(false);
  });

  it('counts a translation as complete only with every ingredient and step', () => {
    expect(isCompleteTranslation(card, hebrew)).toBe(true);
    expect(isCompleteTranslation(card, { ...hebrew, title: ' ' })).toBe(false);
    expect(isCompleteTranslation(card, { ...hebrew, instructions: [{ step: 1, text: 'מערבבים.' }] })).toBe(false);
    expect(isCompleteTranslation(card, { ...hebrew, ingredients: [] })).toBe(false);
  });

  it('works out the language of a recipe that wrongly says English', () => {
    const into = (...codes: string[]) => codes.map((language_code) => ({ language_code }));
    const language = (source_language: string | null, ...codes: string[]) =>
      originalLanguage({ public_slug: SLUG, source_language, translations: into(...codes) });
    expect(language('en', 'es', 'he', 'ru', 'ar')).toBe('en');
    expect(language('en', 'en', 'es', 'ru', 'ar')).toBe('he');
    expect(language('en', 'en', 'es', 'he', 'ru', 'ar')).toBeUndefined();
    expect(language('fr', 'en', 'es', 'he', 'ru', 'ar')).toBe('fr');
    expect(language(null)).toBeUndefined();
  });

  it('lists the original first, then each translation, at its own address', () => {
    expect(recipeVersions(translated)).toEqual([
      { code: 'en', path: `/r/${SLUG}` },
      { code: 'he', path: `/he/r/${SLUG}` },
      { code: 'ru', path: `/ru/r/${SLUG}` },
    ]);
  });

  it('lists recipe pages in the sitemap', async () => {
    mockSupabase(200, [card]);
    const xml = await recipeSitemap(env);
    expect(xml).toContain(`<loc>https://pinch-app.io/r/${SLUG}</loc>`);
    expect(xml).toContain('<lastmod>2026-11-10</lastmod>');
  });

  it('uses the same IndexNow key as the site build', () => {
    expect(INDEXNOW_KEY).toBe(SITE_INDEXNOW_KEY);
  });
});

describe('renderHubPage', () => {
  it('is not counted as a shared recipe (PIN-219)', () => {
    expect(renderHubPage(card, 'en', true)).not.toContain('/track.js');
  });

  it('renders an indexable page that credits the creator and opens the Hub card', () => {
    const html = renderHubPage(card, 'en', true);
    expect(html).toContain('<meta name="robots" content="index, follow, max-image-preview:large" />');
    expect(html).toContain(`<link rel="canonical" href="https://pinch-app.io/r/${SLUG}" />`);
    expect(html).toContain('<p class="eyebrow">Recipe from TikTok</p>');
    expect(html).toContain('All credit goes to the original creator.');
    expect(html).toContain('href="https://www.tiktok.com/@cook/video/123"');
    expect(html).toContain(`href="pinch://hub/${CARD_ID}"`);
    expect(html).toContain(`href="/app/hub/${CARD_ID}"`);
    expect(html).toContain(`intent://hub/${CARD_ID}#Intent`);
    expect(html).toContain('"datePublished":"2026-11-02"');
    expect(html).toContain('"description":"Honey \\u003cButter> Cornbread, made with cornmeal and honey. 15 min · Serves 2. Full ingredients and steps."');
    expect(html).toContain('<h1 dir="auto">Honey &lt;Butter&gt; Cornbread</h1>');
    expect(html).not.toContain('<Butter>');
    expect(html).not.toContain('Shared with you');
  });

  it('credits a website source by its host name', () => {
    const html = renderHubPage({ ...card, platform: 'web', original_url: 'https://www.example.com/cornbread' }, 'en', true);
    expect(html).toContain('<p class="eyebrow">Recipe from example.com</p>');
  });

  it('renders a translation, says so, and links every other version', () => {
    const html = renderHubPage(translated, 'he', true);
    expect(html).toContain('<html lang="he" dir="rtl">');
    expect(html).toContain('לחם תירס בחמאה ודבש</h1>');
    expect(html).toContain('מערבבים.');
    expect(html).toContain(`<link rel="canonical" href="https://pinch-app.io/he/r/${SLUG}" />`);
    expect(html).toContain(`hreflang="en" href="https://pinch-app.io/r/${SLUG}"`);
    expect(html).toContain(`hreflang="he" href="https://pinch-app.io/he/r/${SLUG}"`);
    expect(html).toContain(`hreflang="ru" href="https://pinch-app.io/ru/r/${SLUG}"`);
    expect(html).toContain(`hreflang="x-default" href="https://pinch-app.io/r/${SLUG}"`);
    expect(html).not.toContain('hreflang="ar"');
    expect(html).toContain('"inLanguage":"he"');
    expect(html).toContain('למתכון בשפת המקור');
    expect(renderHubPage({ ...translated, translation: undefined }, 'en', true)).not.toContain('translated this recipe');
  });

  it('marks thin recipe pages noindex', () => {
    expect(renderHubPage(card, 'en', false)).toContain('<meta name="robots" content="noindex" />');
  });
});

describe('handleHubRequest', () => {
  it('ignores other paths', async () => {
    expect(await handleHubRequest(new Request('https://pinch-app.io/recipes/'), env)).toBeNull();
  });

  it('renders a 200 indexable page in the recipe language, whatever the browser says', async () => {
    const fetchMock = mockSupabase(200, [{ ...card, source_language: 'he' }]);
    const response = await handleHubRequest(
      new Request(`https://pinch-app.io/r/${SLUG}`, { headers: { 'Accept-Language': 'es' } }),
      env,
    );
    expect(response?.status).toBe(200);
    expect(response?.headers.get('X-Robots-Tag')).toBeNull();
    expect(response?.headers.get('Vary')).toBeNull();
    const html = await response?.text();
    expect(html).toContain('<html lang="he" dir="rtl">');
    expect(html).toContain('application/ld+json');
    const [url] = fetchMock.mock.calls[0];
    expect(url).toContain('https://example.supabase.co/rest/v1/recipe_cards?');
    expect(url).toContain('id=gte.16dcf08b-fa53-0000-0000-000000000000&id=lte.16dcf08b-fa53-ffff-ffff-ffffffffffff');
  });

  it('gives search engines the tags as keywords, or the names of its collections when it has none', () => {
    const keywords = (recipe: HubRecipe, lang: 'en' | 'he' = 'en') =>
      JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(renderHubPage(recipe, lang, true))![1]).keywords;
    const quick = { diets: ['vegetarian', 'kosher'], contains: ['milk'] };
    expect(keywords({ ...card, ...quick, tags: ['cornbread', 'baked'] })).toBe('cornbread, baked');
    expect(keywords({ ...card, ...quick, tags: [] })).toBe('Kosher recipes');
    expect(keywords({ ...card, ...quick })).toBe('Kosher recipes');
    expect(keywords({ ...card, ...quick, tags: [] }, 'he')).not.toBe('Kosher recipes');
    expect(keywords({ ...card, tags: [] })).toBeUndefined();
  });

  it('sends noindex for thin recipes', async () => {
    mockSupabase(200, [{ ...card, instructions: [] }]);
    const response = await handleHubRequest(new Request(`https://pinch-app.io/r/${SLUG}`), env);
    expect(response?.status).toBe(200);
    expect(response?.headers.get('X-Robots-Tag')).toBe('noindex');
  });

  it('serves the translation at the address of its language', async () => {
    const fetchMock = mockSupabase(200, [translated]);
    const response = await handleHubRequest(new Request(`https://pinch-app.io/he/r/${SLUG}`), env);
    expect(response?.status).toBe(200);
    expect(response?.headers.get('X-Robots-Tag')).toBeNull();
    expect(await response?.text()).toContain('לחם תירס');
    expect(fetchMock.mock.calls[0][0]).toContain('translation.language_code=eq.he');

    const old = await handleHubRequest(new Request('https://pinch-app.io/he/r/old-title-16dcf08bfa53'), env);
    expect(old?.status).toBe(301);
    expect(old?.headers.get('Location')).toBe(`https://pinch-app.io/he/r/${SLUG}`);
  });

  it('keeps half a translation out of search', async () => {
    mockSupabase(200, [{ ...translated, translation: [{ ...hebrew, instructions: [] }] }]);
    const response = await handleHubRequest(new Request(`https://pinch-app.io/he/r/${SLUG}`), env);
    expect(response?.status).toBe(200);
    expect(response?.headers.get('X-Robots-Tag')).toBe('noindex');
  });

  it('goes to the original for its own language, and for now when there is no translation', async () => {
    mockSupabase(200, [{ ...translated, translation: [] }]);
    for (const [lang, status] of [['en', 301], ['ar', 302]] as const) {
      const response = await handleHubRequest(new Request(`https://pinch-app.io/${lang}/r/${SLUG}`), env);
      expect(response?.status).toBe(status);
      expect(response?.headers.get('Location')).toBe(`https://pinch-app.io/r/${SLUG}`);
    }
  });

  it('redirects an old title, upper case or a trailing slash to the canonical URL', async () => {
    for (const path of ['/r/old-title-16dcf08bfa53', '/r/16dcf08bfa53', `/r/${SLUG.toUpperCase()}`, `/r/${SLUG}/`]) {
      mockSupabase(200, [card]);
      const response = await handleHubRequest(new Request(`https://pinch-app.io${path}`), env);
      expect(response?.status).toBe(301);
      expect(response?.headers.get('Location')).toBe(`https://pinch-app.io/r/${SLUG}`);
    }
  });

  it('prefers the exact slug when two cards share the id digits', async () => {
    mockSupabase(200, [{ ...card, public_slug: 'other-16dcf08bfa53' }, card]);
    const response = await handleHubRequest(new Request(`https://pinch-app.io/r/${SLUG}`), env);
    expect(response?.status).toBe(200);
  });

  it('returns a noindex 404 for unknown recipes and bad slugs', async () => {
    mockSupabase(200, []);
    const missing = await handleHubRequest(new Request(`https://pinch-app.io/r/${SLUG}`), env);
    expect(missing?.status).toBe(404);
    expect(missing?.headers.get('X-Robots-Tag')).toBe('noindex');

    const fetchMock = mockSupabase(200, [card]);
    const bad = await handleHubRequest(new Request('https://pinch-app.io/r/cornbread'), env);
    expect(bad?.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('puts one serving of calories and macros in the Recipe schema (PIN-80)', async () => {
    const fetchMock = mockSupabase(200, [{ ...card, calories: 900, nutrition: { protein_g: 60, carbs_g: 80, fat_g: 36 } }]);
    const response = await handleHubRequest(new Request(`https://pinch-app.io/r/${SLUG}`), env);
    const html = (await response?.text()) ?? '';
    expect(fetchMock.mock.calls[0][0]).toContain(',calories,');
    expect(fetchMock.mock.calls[0][0]).toContain(',nutrition,');
    expect(html).toContain(
      '"nutrition":{"@type":"NutritionInformation","servingSize":"1 serving","calories":"450 calories","proteinContent":"30 g","carbohydrateContent":"40 g","fatContent":"18 g"}',
    );
  });

  it('returns a retryable 503 when Supabase fails', async () => {
    mockSupabase(500, { message: 'boom' });
    const response = await handleHubRequest(new Request(`https://pinch-app.io/r/${SLUG}`), env);
    expect(response?.status).toBe(503);
    expect(response?.headers.get('Retry-After')).toBe('60');
  });
});

describe('handleSitemapRequest', () => {
  it('serves indexable Hub recipes as a sitemap', async () => {
    const fetchMock = mockSupabase(200, [card, { ...card, public_slug: 'thin-aaaaaaaaaaaa', instructions: [] }]);
    const response = await handleSitemapRequest(new Request('https://pinch-app.io/sitemap-recipes.xml'), env);
    expect(response?.status).toBe(200);
    expect(response?.headers.get('Content-Type')).toBe('application/xml; charset=utf-8');
    const xml = await response?.text();
    expect(xml).toContain(SLUG);
    expect(xml).not.toContain('thin-aaaaaaaaaaaa');
    expect(fetchMock.mock.calls[0][0]).toContain('extraction_status=eq.full');
  });

  it('has a sitemap for each language', async () => {
    const row = { language_code: 'he', created_at: '2026-11-12T08:00:00Z', card: { public_slug: SLUG } };
    const fetchMock = mockSupabase(200, [row]);
    const get = async (file: string) =>
      (await (await handleSitemapRequest(new Request(`https://pinch-app.io/${file}`), env))?.text()) ?? '';
    const xml = await get('sitemap-recipes-he.xml');
    expect(xml).toContain(`<loc>https://pinch-app.io/he/r/${SLUG}</loc>\n    <lastmod>2026-11-12</lastmod>`);
    expect(xml).toContain('<loc>https://pinch-app.io/he/recipes/kosher/</loc>');
    expect(fetchMock.mock.calls[0][0]).toContain('/recipe_card_translations?');
    expect(fetchMock.mock.calls[0][0]).toContain('&language_code=eq.he');
    expect(await get('sitemap-recipes-en.xml')).not.toContain('/recipes/kosher/');
    expect(await handleSitemapRequest(new Request('https://pinch-app.io/sitemap-recipes-fr.xml'), env)).toBeNull();
  });

  it('ignores other paths and fails soft', async () => {
    expect(await handleSitemapRequest(new Request('https://pinch-app.io/sitemap.xml'), env)).toBeNull();
    mockSupabase(500, {});
    const response = await handleSitemapRequest(new Request('https://pinch-app.io/sitemap-recipes.xml'), env);
    expect(response?.status).toBe(503);
  });
});

describe('IndexNow', () => {
  it('sends recipes changed since the last run', async () => {
    const row = { language_code: 'he', created_at: '2026-11-18T07:00:00Z', card: { public_slug: SLUG } };
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
      url.includes('indexnow')
        ? new Response('', { status: 202 })
        : new Response(JSON.stringify(url.includes('/recipe_card_translations?') ? [row] : [card])),
    );
    vi.stubGlobal('fetch', fetchMock);
    await expect(submitChangedRecipes(env, new Date('2026-11-18T06:17:00Z'))).resolves.toBe(
      'IndexNow: sent 2 recipe URL(s)',
    );
    expect(fetchMock.mock.calls[0][0]).toContain('updated_at=gte.2026-11-18T06:17:00.000Z');
    expect(fetchMock.mock.calls[1][0]).toContain('created_at=gte.2026-11-18T06:17:00.000Z');
    const [endpoint, init] = fetchMock.mock.calls[2];
    expect(endpoint).toBe('https://api.indexnow.org/indexnow');
    expect(JSON.parse(init?.body as string)).toMatchObject({
      host: 'pinch-app.io',
      key: INDEXNOW_KEY,
      keyLocation: `https://pinch-app.io/${INDEXNOW_KEY}.txt`,
      urlList: [`https://pinch-app.io/r/${SLUG}`, `https://pinch-app.io/he/r/${SLUG}`],
    });
  });

  it('skips the request when nothing changed', async () => {
    const fetchMock = mockSupabase(200, []);
    await expect(submitChangedRecipes(env, new Date())).resolves.toBe('IndexNow: no changed recipes');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('runs from the cron trigger with a 26 hour window', async () => {
    const fetchMock = mockSupabase(200, []);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    await worker.scheduled({ scheduledTime: Date.parse('2026-11-19T06:17:00Z') }, env);
    expect(fetchMock.mock.calls[0][0]).toContain('updated_at=gte.2026-11-18T04:17:00.000Z');
  });
});

describe('amounts Pinch guessed (ADR 047)', () => {
  const guess = { metric: { quantity: 2, unit: 'g' }, spoons: { quantity: 0.25, unit: 'tsp' } };
  const [cornmeal, honey, salt] = card.ingredients as object[];
  const guessed: HubRecipe = { ...translated, ingredients: [cornmeal, honey, { ...salt, guess }] };

  it('shows them with ≈ and a note, and keeps them out of the data for search engines', () => {
    const html = renderHubPage({ ...guessed, translation: undefined }, 'en', true);
    expect(html).toContain('<bdi dir="auto">≈ 2 g</bdi></span><span class="name" dir="auto">salt</span>');
    expect(html).toContain('this is Pinch’s guess');
    expect(html).toContain('"recipeIngredient":["200 g cornmeal","⅓ cup honey","salt"]');
  });

  it('shows them on a translated page, in its units', () => {
    const html = renderHubPage(guessed, 'he', true);
    expect(html).toMatch(/≈ 2 [^<a-z]+<\/bdi><\/span><span class="name" dir="auto">מלח<\/span>/);
    expect(html).toContain('הניחוש של Pinch');
  });

  it('has no note without a guess', () => {
    expect(renderHubPage(card, 'en', true)).not.toContain('class="guessed"');
  });
});
