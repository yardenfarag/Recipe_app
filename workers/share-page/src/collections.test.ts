import { afterEach, describe, expect, it, vi } from 'vitest';

import { ThemePacks } from '../../../shared/constants/themes';
import { THEME_STORAGE } from '../../../web/lib/theme';
import { renderCollectionPage } from './collectionPages';
import { ALL_RECIPES, collectionBySlug, COLLECTIONS, collectionsFor, featuredIn, inCollection, PET_TREATS, textOf } from './collections';
import { translatedSlugs } from './collectionText';
import { closestRecipes, collectionFilters, fetchFeaturedPhotos, fetchRelated } from './hub';
import worker, { handleCollectionRequest, handleHubRequest } from './index';
import { hubDescription, type HubRecipe, hubTitle, mainIngredients } from './render';
import { PAGE_LANGUAGES } from './strings';

const env = { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_KEY: 'sb_publishable_test' };
const vegan = collectionBySlug('vegan-desserts')!;

const brownies: HubRecipe = {
  id: '16dcf08b-fa53-4a1b-9c2d-0e1f2a3b4c5d',
  public_slug: 'black-bean-brownies-16dcf08bfa53',
  title: 'Black Bean Brownies',
  image_url: 'https://cdn.example.com/brownies.jpg',
  ingredients: [{ name: 'black beans, drained' }, { name: 'salt' }, { name: 'cocoa powder' }, { name: 'maple syrup' }],
  instructions: [{ step: 1, text: 'Blend.' }],
  servings: 8,
  calories: 1200,
  estimated_time_minutes: 35,
  tags: ['dessert', 'brownies', 'chocolate'],
  diets: ['vegan', 'gluten_free', 'kosher'],
  contains: [],
  extraction_status: 'full',
  source_language: 'en',
};
const listed = { public_slug: 'a-000000000001', title: 'A <b>', image_url: 'https://cdn.example.com/a.jpg', estimated_time_minutes: 20 };

/** Answers every Supabase call the same way, with the total PostgREST puts in Content-Range. */
function mockList(rows: unknown[], total = rows.length, status = 200) {
  const fetchMock = vi.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify(rows), { status, headers: { 'Content-Range': `0-${rows.length}/${total}` } }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const get = (path: string) => handleCollectionRequest(new Request(`https://pinch-app.io${path}`), env);

afterEach(() => vi.unstubAllGlobals());

describe('collection rules', () => {
  it('has one address per collection', () => {
    const slugs = [...COLLECTIONS, ALL_RECIPES, PET_TREATS].map(({ slug }) => slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('matches on tags, diet and time together', () => {
    expect(inCollection(brownies, vegan)).toBe(true);
    expect(inCollection({ ...brownies, tags: ['soup'] }, vegan)).toBe(false);
    expect(inCollection({ ...brownies, diets: [] }, vegan)).toBe(false);
    const quick = collectionBySlug('30-minute-dinners')!;
    expect(inCollection({ tags: ['dinner'], estimated_time_minutes: 30 }, quick)).toBe(true);
    expect(inCollection({ tags: ['dinner'], estimated_time_minutes: 31 }, quick)).toBe(false);
    expect(inCollection({ tags: ['dinner'] }, quick)).toBe(false);
    expect(inCollection({ tags: ['dinner', 'cake'], estimated_time_minutes: 20 }, quick)).toBe(false);
  });

  it('keeps a recipe off a diet page when its allergens say otherwise', () => {
    expect(inCollection({ ...brownies, contains: ['milk'] }, vegan)).toBe(false);
    expect(inCollection({ ...brownies, contains: null }, vegan)).toBe(false);
  });

  it('keeps shellfish and pork off the kosher and halal pages', () => {
    const kosher = collectionBySlug('kosher')!;
    const halal = collectionBySlug('halal')!;
    const labelled = { diets: ['kosher', 'halal'], contains: [] as string[] };
    expect(inCollection(labelled, kosher) && inCollection(labelled, halal)).toBe(true);
    expect(inCollection({ ...labelled, contains: ['shellfish'] }, kosher)).toBe(false);
    expect(inCollection({ ...labelled, contains: ['shellfish'] }, halal)).toBe(true);
    expect(inCollection({ ...labelled, contains: ['pork'] }, kosher)).toBe(false);
    expect(inCollection({ ...labelled, contains: ['pork'] }, halal)).toBe(false);
  });

  it('has a name and an intro for every collection in every language', () => {
    const slugs = [...COLLECTIONS, ALL_RECIPES, PET_TREATS].map(({ slug }) => slug).sort();
    for (const lang of ['es', 'he', 'ru', 'ar'] as const) {
      expect([...translatedSlugs(lang)].sort()).toEqual(slugs);
      for (const slug of slugs) {
        const collection = collectionBySlug(slug)!;
        const { name, label, intro } = textOf(collection, lang);
        for (const text of [name, label, intro]) expect(text.trim(), `${lang} ${slug}`).not.toBe('');
        expect(intro, `${lang} ${slug}`).not.toBe(collection.intro);
      }
    }
  });

  it('asks the database the same question', () => {
    const filters = decodeURIComponent(collectionFilters(vegan));
    expect(filters).toContain('ingredients->2=not.is.null');
    expect(filters).toContain('tags=ov.{"dessert",');
    expect(filters).toContain('diets=cs.{"vegan"}');
    expect(filters).toContain('contains=not.ov.{"milk","eggs","fish","shellfish","pork"}');
    expect(collectionFilters(collectionBySlug('30-minute-dinners')!)).toContain('estimated_time_minutes=lte.30');
  });

  it('links a recipe to its narrowest collections first', () => {
    const slugs = collectionsFor(brownies).map(({ slug }) => slug);
    expect(slugs.slice(0, 2)).toEqual(['vegan-desserts', 'gluten-free-desserts']);
    expect(slugs).toContain('chocolate');
  });
});

describe('collection pages', () => {
  it('lists every collection on /recipes/', async () => {
    mockList([listed]);
    const response = await get('/recipes/');
    expect(response?.status).toBe(200);
    expect(response?.headers.get('X-Robots-Tag')).toBeNull();
    const html = (await response?.text()) ?? '';
    for (const { slug } of [...COLLECTIONS, ALL_RECIPES]) expect(html).toContain(`href="/recipes/${slug}/"`);
    expect(html).toContain('href="/r/a-000000000001"');
    expect(html).toContain('<link rel="canonical" href="https://pinch-app.io/recipes/" />');
  });

  it('opens with a photo tile for each popular collection', async () => {
    mockList([listed]);
    const html = (await (await get('/recipes/'))?.text()) ?? '';
    for (const collection of featuredIn('en')) expect(html).toContain(`<span>${textOf(collection, 'en').label}</span>`);
    for (const lang of PAGE_LANGUAGES) expect(featuredIn(lang)).toHaveLength(8);
    expect(featuredIn('he').map(({ slug }) => slug)).toContain('kosher');
    expect(featuredIn('ar').map(({ slug }) => slug)).toContain('halal');
  });

  it('has a sidebar with every collection, open at the current topic', async () => {
    mockList([listed]);
    const html = (await (await get('/recipes/vegan-desserts/'))?.text()) ?? '';
    for (const { slug } of [...COLLECTIONS, ALL_RECIPES]) expect(html).toContain(`href="/recipes/${slug}/"`);
    expect(html).toContain('<a href="/recipes/vegan-desserts/" aria-current="page">Vegan desserts</a>');
    expect(html.match(/<details open>/g)).toHaveLength(1);
    expect(html).toMatch(/<details open>\s*<summary>By diet/);
  });

  it('gives every tile its own photo', async () => {
    mockList([{ image_url: 'https://cdn.example.com/1.jpg' }, { image_url: 'https://cdn.example.com/2.jpg' }]);
    const photos = [...(await fetchFeaturedPhotos(env)).values()];
    expect(photos).toEqual(['https://cdn.example.com/1.jpg', 'https://cdn.example.com/2.jpg']);
  });

  it('still lists the collections when Supabase is down', async () => {
    mockList([], 0, 500);
    const response = await get('/recipes/');
    expect(response?.status).toBe(200);
    expect(response?.headers.get('Cache-Control')).toBe('no-store');
  });

  it('renders a collection with its recipes, schema and page links', async () => {
    const fetchMock = mockList([listed], 100);
    const html = (await (await get('/recipes/vegan-desserts/?page=2'))?.text()) ?? '';
    expect(html).toContain('<title>Vegan dessert recipes, page 2 · Pinch</title>');
    expect(html).toContain('<link rel="canonical" href="https://pinch-app.io/recipes/vegan-desserts/?page=2" />');
    expect(html).toContain('<h1>Vegan dessert recipes</h1>');
    expect(html).toContain('A &lt;b&gt;');
    expect(html).toContain('"@type":"ItemList"');
    expect(html).toContain('"@type":"BreadcrumbList"');
    expect(html).toContain('<a href="/recipes/vegan-desserts/" aria-label="Page 1">1</a><b aria-current="page">2</b>');
    expect(html).toContain('aria-label="Page 3"');
    expect(html).toContain('If you have an allergy');
    expect(fetchMock.mock.calls[0][0]).toContain('&limit=48&offset=48');
  });

  it('keeps a collection with only a few recipes out of search', async () => {
    mockList([listed], 2);
    const response = await get('/recipes/vegan-desserts/');
    expect(response?.status).toBe(200);
    expect(response?.headers.get('X-Robots-Tag')).toBe('noindex');
  });

  it('sends other spellings of an address to the one with the slash', async () => {
    for (const [path, to] of [
      ['/recipes', '/recipes/'],
      ['/recipes/vegan', '/recipes/vegan/'],
      ['/recipes/VEGAN/?page=2', '/recipes/vegan/?page=2'],
    ]) {
      const response = await get(path);
      expect(response?.status).toBe(301);
      expect(response?.headers.get('Location')).toBe(`https://pinch-app.io${to}`);
    }
  });

  it('answers 404 for unknown collections and pages, and 503 when Supabase fails', async () => {
    mockList([], 0);
    expect((await get('/recipes/nope/'))?.status).toBe(404);
    expect((await get('/recipes/vegan/?page=0'))?.status).toBe(404);
    expect((await get('/recipes/vegan/?page=99'))?.status).toBe(404);
    mockList([], 0, 500);
    expect((await get('/recipes/vegan/'))?.status).toBe(503);
  });

  it('leaves addresses that only start the same to the site', async () => {
    expect(await get('/recipes-and-more')).toBeNull();
    expect(await get('/recipes/vegan/extra')).toBeNull();
  });

  it('has the same pages in the other languages', async () => {
    const fetchMock = mockList([{ ...listed, translation: [{ title: 'עוגה' }] }], 100);
    const html = (await (await get('/he/recipes/vegan-desserts/'))?.text()) ?? '';
    expect(html).toContain('<html lang="he" dir="rtl">');
    expect(html).toContain('<link rel="canonical" href="https://pinch-app.io/he/recipes/vegan-desserts/" />');
    expect(html).toContain('hreflang="en" href="https://pinch-app.io/recipes/vegan-desserts/"');
    expect(html).toContain('hreflang="ar" href="https://pinch-app.io/ar/recipes/vegan-desserts/"');
    expect(html).toContain('hreflang="x-default" href="https://pinch-app.io/recipes/vegan-desserts/"');
    expect(html).toContain('href="/he/r/a-000000000001"');
    expect(html).toContain('עוגה');
    expect(html).not.toContain('href="/recipes/vegan/"');
    const asked = decodeURIComponent(fetchMock.mock.calls[0][0]);
    expect(asked).toContain('translation.language_code=eq.he');
    expect(asked).toContain('or=(source_language.eq.he,translation.not.is.null)');
  });

  it('tells search engines about the other languages on the first page only', async () => {
    mockList([listed], 100);
    const html = (await (await get('/ru/recipes/vegan/?page=2'))?.text()) ?? '';
    expect(html).not.toContain('rel="alternate" hreflang');
    expect(html).toContain('href="/recipes/vegan/"');
  });

  it('redirects and answers 404 in the language of the address', async () => {
    const response = await get('/he/recipes/Kosher?page=2');
    expect(response?.status).toBe(301);
    expect(response?.headers.get('Location')).toBe('https://pinch-app.io/he/recipes/kosher/?page=2');
    const missing = await get('/ar/recipes/nope/');
    expect(missing?.status).toBe(404);
    expect(await missing?.text()).toContain('<html lang="ar" dir="rtl">');
    expect(await get('/fr/recipes/')).toBeNull();
  });

  it('says the kosher and halal labels are not a certificate', async () => {
    mockList([listed], 100);
    expect(await (await get('/recipes/kosher/'))?.text()).toContain('certified kosher');
    expect(await (await get('/recipes/halal-dinners/'))?.text()).toContain('certified halal');
    expect(await (await get('/recipes/vegan/'))?.text()).not.toContain('certified');
  });

  it('uses only theme colours', () => {
    const html = renderCollectionPage(vegan, { recipes: [listed], total: 1, pageNumber: 1, pageCount: 1, indexable: true });
    const known = new Set(Object.values(ThemePacks).flatMap((pack) => [...Object.values(pack.light), ...Object.values(pack.dark)]));
    const used = html.match(/#[0-9a-f]{6}\b/gi) ?? [];
    expect(used.filter((colour) => !known.has(colour))).toEqual([]);
  });
});

describe('long times', () => {
  it('shows hours and minutes from an hour up, as the app does', async () => {
    mockList([{ ...listed, estimated_time_minutes: 425 }, { ...listed, estimated_time_minutes: 120 }]);
    const html = (await (await get('/recipes/'))?.text()) ?? '';
    expect(html).toContain('<span class="time">7 hr 5 min</span>');
    expect(html).toContain('<span class="time">2 hr</span>');
    expect(hubDescription({ ...brownies, estimated_time_minutes: 75 }, 'he')).toContain('1 שע׳ 15 דק׳');
  });
});

describe('light and dark', () => {
  it('has a labelled button on the pages, saved under the web app’s key', async () => {
    mockList([listed]);
    const html = (await (await get('/recipes/'))?.text()) ?? '';
    expect(html).toContain('aria-label="Dark mode" aria-pressed="false" hidden');
    expect(html).toContain(`localStorage.setItem('${THEME_STORAGE.preference}', same ? 'system' : next)`);
  });
});

describe('more like this', () => {
  it('puts rare shared tags before common ones', () => {
    const other = (slug: string, tags: string[]) => ({ ...listed, public_slug: slug, tags });
    const others = [other('a', ['dinner']), other('b', ['dinner']), other('c', ['dinner', 'tofu']), other('d', ['cake'])];
    expect(closestRecipes({ tags: ['dinner', 'tofu'] }, others, 3).map((r) => r.public_slug)).toEqual(['c', 'a', 'b']);
  });

  it('asks for the same language and goes round to the start of the list', async () => {
    const fetchMock = mockList([{ ...listed, tags: ['dessert'] }]);
    await fetchRelated(env, { ...brownies, source_language: 'he', tags: ['קינוח', 'a"b'] }, 'he');
    const urls = fetchMock.mock.calls.map(([url]) => decodeURIComponent(url));
    expect(urls[0]).toContain('or=(source_language.eq.he,translation.not.is.null)');
    expect(urls[0]).toContain('tags=ov.{"קינוח","a\\"b"}');
    expect(urls[0]).toContain(`id=gt.${brownies.id}`);
    expect(urls[1]).toContain(`id=lt.${brownies.id}`);
  });

  it('shows on the recipe page, and the page survives without it', async () => {
    const request = () => handleHubRequest(new Request(`https://pinch-app.io/r/${brownies.public_slug}`), env);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('tags=ov') ? [{ ...listed, tags: ['dessert'] }] : [brownies]))));
    const html = (await (await request())?.text()) ?? '';
    expect(html).toContain('<h2>More like this</h2>');
    expect(html).toContain('href="/r/a-000000000001"');
    expect(html).toContain('href="/recipes/vegan-desserts/"');

    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.includes('tags=ov') ? new Response('', { status: 500 }) : new Response(JSON.stringify([brownies])))));
    expect((await request())?.status).toBe(200);
  });
});

describe('search titles and descriptions', () => {
  it('says "recipe" once, and drops the brand when the title is long', () => {
    expect(hubTitle({ title: 'Blueberry Dump Cake' }, 'en')).toBe('Blueberry Dump Cake Recipe · Pinch');
    expect(hubTitle({ title: 'Chia Pudding Recipe' }, 'en')).toBe('Chia Pudding Recipe · Pinch');
    expect(hubTitle({ title: 'מתכון להום פרייז' }, 'he')).toBe('מתכון להום פרייז · Pinch');
    expect(hubTitle({ title: 'Croissant-Shaped Brown Butter Cinnamon Rolls' }, 'en')).toBe(
      'Croissant-Shaped Brown Butter Cinnamon Rolls Recipe · Pinch',
    );
    expect(hubTitle({ title: 'Mushroom Congee with Ginger, Leeks and Mushrooms' }, 'en')).toBe(
      'Mushroom Congee with Ginger, Leeks and Mushrooms Recipe',
    );
  });

  it('describes the dish by what is in it', () => {
    expect(mainIngredients(brownies)).toEqual(['black beans', 'cocoa powder', 'maple syrup']);
    expect(hubDescription(brownies)).toBe(
      'Black Bean Brownies, made with black beans, cocoa powder, and maple syrup. 35 min · Serves 8 · ~150 calories per serving. Full ingredients and steps.',
    );
    expect(hubDescription({ title: 'Toast' })).toBe('Toast. Full ingredients and steps.');
  });

  it('works in every page language', () => {
    for (const lang of PAGE_LANGUAGES) {
      expect(hubDescription(brownies, lang)).not.toMatch(/[{}]/);
      expect(hubTitle(brownies, lang)).toContain('Black Bean Brownies');
    }
  });
});

describe('worker', () => {
  it('routes /recipes/ and lists it in the recipe sitemap', async () => {
    mockList([brownies]);
    expect((await worker.fetch(new Request('https://pinch-app.io/recipes/'), env)).status).toBe(200);
    const xml = await (await worker.fetch(new Request('https://pinch-app.io/sitemap-recipes.xml'), env)).text();
    expect(xml).toContain('<loc>https://pinch-app.io/recipes/</loc>');
    expect(xml).toContain('<loc>https://pinch-app.io/recipes/vegan-desserts/</loc>');
  });
});
