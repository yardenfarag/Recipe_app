import { afterEach, describe, expect, it, vi } from 'vitest';

import { handleMenuRequest } from './index';
import { menuDate, renderMenuNotice, renderMenuPage, type SharedMenu } from './menu';
import { MENU_STRINGS } from './menuStrings';
import { PAGE_LANGUAGES } from './strings';

const TOKEN = 'AbCdEfGhIjKlMnOpQrStUv_-';
const env = { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_KEY: 'anon' };
const NOW = new Date('2026-12-13T12:00:00Z');

const menu: SharedMenu = {
  name: 'Friday <dinner>',
  date: '2026-12-18',
  dishes: [
    { course: 'starter', title: 'Tomato soup' },
    { course: 'main', title: 'Roast chicken', image_url: 'https://cdn.example.com/chicken.webp' },
    { course: 'dessert', title: 'עוגת שוקולד', image_url: 'javascript:alert(1)' },
  ],
};
const withRecipes: SharedMenu = {
  ...menu,
  dishes: [
    {
      course: 'main',
      title: 'Roast chicken',
      recipe: {
        title: 'Roast chicken',
        servings: 4,
        source_language: 'es',
        original_url: 'https://www.tiktok.com/@cook/video/1',
        platform: 'tiktok',
        ingredients: [{ name: 'chicken', quantity: 1, unit: '' }],
        instructions: [{ step: 1, text: 'Roast it.' }],
      },
    },
  ],
};

const answer = (status: number, body: unknown) => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};
const get = (path: string, headers?: Record<string, string>) =>
  handleMenuRequest(new Request(`https://pinch-app.io${path}`, { headers }), env);

afterEach(() => void vi.unstubAllGlobals());

describe('the page', () => {
  it('shows the dishes under their courses, and leaves out a course with none', () => {
    const body = renderMenuPage(menu, TOKEN, 'en', NOW);
    expect(body).toContain('Friday &lt;dinner&gt;');
    expect(body).toContain('Friday, December 18');
    expect([...body.matchAll(/<h2>([^<]+)<\/h2>/g)].map(([, name]) => name)).toEqual(['Starters', 'Mains', 'Desserts']);
    expect(body).toContain('https://cdn.example.com/chicken.webp');
    expect(body).not.toContain('javascript:alert');
    expect(body).not.toContain('<details><summary class="line">');
  });

  it('never offers the app: the guest came for the menu', () => {
    for (const body of [renderMenuPage(withRecipes, TOKEN, 'en', NOW), renderMenuNotice('gone'), renderMenuNotice('failed')]) {
      expect(body.replace(/<style>[\s\S]*?<\/style>/, '')).not.toMatch(/apps\.apple\.com|play\.google\.com|apple-itunes-app|Get the app|Open in Pinch/);
      expect(body).toContain('Made with Pinch');
      expect(body).toContain('<meta name="robots" content="noindex" />');
    }
  });

  it('folds each recipe under its dish when the host shares them', () => {
    const body = renderMenuPage(withRecipes, TOKEN, 'en', NOW);
    for (const text of ['<details><summary class="line">', 'Roast it.', 'chicken', 'Original recipe on TikTok']) {
      expect(body).toContain(text);
    }
  });

  it('has every course in every language, and the year only when it helps', () => {
    for (const lang of PAGE_LANGUAGES) {
      const body = renderMenuPage(menu, TOKEN, lang, NOW);
      expect(body).toContain(`<html lang="${lang}" dir="${lang === 'he' || lang === 'ar' ? 'rtl' : 'ltr'}">`);
      expect(body).toContain(MENU_STRINGS[lang].courses.main);
    }
    expect(menuDate('2027-01-02', 'en', NOW)).toBe('Saturday, January 2, 2027');
    expect(menuDate('not a date', 'en', NOW)).toBe('');
  });
});

describe('handleMenuRequest', () => {
  it('answers only /m/<token>', async () => {
    expect(await get('/app/m/x')).toBeNull();
    expect(await get('/mushrooms')).toBeNull();
  });

  it('reads the menu and shows it in the visitor’s language', async () => {
    const fetchMock = answer(200, { status: 'ok', event: menu });
    const response = await get(`/m/${TOKEN}`, { 'Accept-Language': 'he-IL,he;q=0.9' });
    expect(response?.status).toBe(200);
    expect(response?.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(response?.headers.get('Cache-Control')).toBe('public, max-age=60');
    expect(await response?.text()).toContain('עיקריות');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.supabase.co/functions/v1/event-share',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ token: TOKEN }) }),
    );
  });

  it('gives a chat preview the language of the recipes', async () => {
    answer(200, { status: 'ok', event: withRecipes });
    expect(await (await get(`/m/${TOKEN}`))?.text()).toContain('<html lang="es"');
  });

  it('says a link is off, and never asks about something that isn’t a token', async () => {
    answer(404, { code: 'menu_not_found' });
    const gone = await get(`/m/${TOKEN}`);
    expect(gone?.status).toBe(404);
    expect(await gone?.text()).toContain('This menu isn’t shared any more');

    const fetchMock = answer(200, {});
    expect((await get('/m/%3Cscript%3E'))?.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('can be tried again when it couldn’t be read', async () => {
    for (const [status, body] of [[500, {}], [200, { status: 'ok' }]] as const) {
      answer(status, body);
      const response = await get(`/m/${TOKEN}`);
      expect(response?.status).toBe(503);
      expect(response?.headers.get('Retry-After')).toBe('60');
    }
  });
});
