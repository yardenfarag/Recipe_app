// Treats for dogs and cats on the public pages (PIN-243, ADR 044): never among the food for people, on their own page,
// and nothing breaks while the database doesn't have `treat_for` yet.

import { afterEach, describe, expect, it, vi } from 'vitest';

import ar from '../../../shared/i18n/locales/ar';
import en from '../../../shared/i18n/locales/en';
import es from '../../../shared/i18n/locales/es';
import he from '../../../shared/i18n/locales/he';
import ru from '../../../shared/i18n/locales/ru';
import { ALL_RECIPES, COLLECTIONS, collectionsFor, inCollection, MIN_COLLECTION, PET_TREATS, textOf } from './collections';
import { collectionFilters } from './hub';
import worker from './index';
import { type HubRecipe, renderSharePage } from './render';
import { PAGE_LANGUAGES, stringsFor } from './strings';

const env = { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_KEY: 'sb_publishable_test' };

const pasta: HubRecipe = {
  id: '16dcf08b-fa53-4a1b-9c2d-0e1f2a3b4c5d',
  public_slug: 'pasta-16dcf08bfa53',
  title: 'Pasta',
  ingredients: [{ name: 'pasta' }, { name: 'tomatoes' }, { name: 'basil' }],
  instructions: [{ step: 1, text: 'Cook.' }],
  servings: 4,
  calories: 1600,
  tags: ['dinner', 'pasta'],
  diets: ['vegan'],
  contains: [],
  extraction_status: 'full',
  source_language: 'en',
  treat_for: null,
};
const biscuits: HubRecipe = {
  ...pasta,
  id: '26dcf08b-fa53-4a1b-9c2d-0e1f2a3b4c5d',
  public_slug: 'pumpkin-biscuits-26dcf08bfa53',
  title: 'Pumpkin Biscuits',
  ingredients: [{ name: 'pumpkin puree' }, { name: 'peanut butter' }, { name: 'oat flour' }],
  servings: 24,
  nutrition: { protein_g: 60, carbs_g: 80, fat_g: 36 },
  estimated_time_minutes: 40,
  // A label from before it was known to be a treat must not count either.
  tags: ['snack', 'vegan', 'gluten-free'],
  diets: ['vegan', 'gluten_free'],
  treat_for: ['dog'],
};

/**
 * Supabase as far as these pages ask it: cards by id, and lists by `treat_for`. `treats` is how many treats there are.
 * `migrated: false` answers a query that names the column the way PostgREST does when it isn't there.
 */
function mockSupabase({ treats = 0, migrated = true }: { treats?: number; migrated?: boolean } = {}) {
  const asked: string[] = [];
  const answer = (rows: unknown, status = 200, total?: number) =>
    new Response(JSON.stringify(rows), { status, headers: total === undefined ? {} : { 'Content-Range': `0-0/${total}` } });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      const url = decodeURIComponent(input);
      asked.push(url);
      if (!migrated && url.includes('treat_for')) {
        return answer({ code: '42703', details: null, hint: null, message: 'column recipe_cards.treat_for does not exist' }, 400);
      }
      if (url.includes('/recipe_card_translations?')) return answer([]);
      if (url.includes('id=gte.')) return answer([url.includes('id=gte.16') ? pasta : biscuits]);
      if (/treat_for=(not|ov)\./.test(url)) return answer(treats ? [biscuits] : [], 200, treats);
      return answer([pasta], 200, 100);
    }),
  );
  return asked;
}

const get = (path: string) => worker.fetch(new Request(`https://pinch-app.io${path}`), env);
const htmlOf = async (path: string) => (await get(path)).text();
const lists = (asked: string[]) => asked.filter((url) => url.includes('/recipe_cards?') && !url.includes('id=gte.'));

const PETS_PAGE = '/recipes/dog-and-cat-treats/';

afterEach(() => vi.unstubAllGlobals());

describe('food for people', () => {
  it('leaves treats out of every collection', () => {
    for (const collection of [...COLLECTIONS, ALL_RECIPES]) {
      expect(collectionFilters(collection)).toContain('&treat_for=is.null');
      expect(inCollection(biscuits, collection)).toBe(false);
    }
    expect(collectionFilters(PET_TREATS)).toContain('&treat_for=not.is.null');
    expect(inCollection(biscuits, PET_TREATS)).toBe(true);
    expect(inCollection(pasta, PET_TREATS)).toBe(false);
  });

  it('asks for no treats on the lists, the photo tiles and "More like this"', async () => {
    const asked = mockSupabase({ treats: 20 });
    for (const path of ['/recipes/', '/recipes/all/', '/recipes/snacks/', `/r/${pasta.public_slug}`]) await get(path);
    // The one other question is whether there are enough treats to link to.
    const others = lists(asked).filter((url) => !url.includes('treat_for=is.null'));
    expect(others).toHaveLength(3);
    for (const url of others) expect(url).toContain('treat_for=not.is.null');
    expect(lists(asked).some((url) => url.includes('tags=ov.{"dinner","pasta"}&treat_for=is.null'))).toBe(true);
  });

  it('keeps its calories and its collections', async () => {
    mockSupabase({ treats: 20 });
    const html = await htmlOf(`/r/${pasta.public_slug}`);
    expect(html).toContain('"calories":"400 calories"');
    expect(html).toContain('href="/recipes/vegan-dinners/"');
    expect(html).not.toContain(PETS_PAGE);
    expect(html).not.toContain('class="treat"');
  });
});

describe('the page with the treats', () => {
  it('lists treats only, says which pet each is for, and claims no calories', async () => {
    const asked = mockSupabase({ treats: MIN_COLLECTION });
    const response = await get(PETS_PAGE);
    expect(response.status).toBe(200);
    expect(response.headers.get('X-Robots-Tag')).toBeNull();
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=3600');
    const html = await response.text();
    expect(html).toContain('<h1>Treats for dogs and cats</h1>');
    expect(html).toContain('<span class="time">For dogs · 40 min</span>');
    expect(html).toContain(stringsFor('en').treatNote);
    expect(html).not.toMatch(/calories/i);
    expect(html).toContain(`<a href="${PETS_PAGE}" aria-current="page">`);
    expect(lists(asked).every((url) => url.includes('treat_for=not.is.null'))).toBe(true);
  });

  it('works in every language', async () => {
    mockSupabase({ treats: MIN_COLLECTION });
    for (const lang of PAGE_LANGUAGES) {
      const prefix = lang === 'en' ? '' : `/${lang}`;
      expect(await htmlOf(`${prefix}${PETS_PAGE}`)).toContain(`<h1>${textOf(PET_TREATS, lang).name}</h1>`);
    }
  });

  it('stays out of search and out of links with too few recipes', async () => {
    mockSupabase({ treats: MIN_COLLECTION - 1 });
    const response = await get(PETS_PAGE);
    expect(response.status).toBe(200);
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
    const paths = ['/recipes/', '/he/recipes/', '/recipes/snacks/', '/sitemap-recipes.xml', '/sitemap-recipes-he.xml', `/r/${biscuits.public_slug}`];
    for (const path of paths) expect(await htmlOf(path), path).not.toContain('/recipes/dog-and-cat-treats/');
    mockSupabase({ treats: MIN_COLLECTION });
    for (const path of paths) expect(await htmlOf(path), path).toContain('/recipes/dog-and-cat-treats/');
  });

  it('is not there at all without treats', async () => {
    mockSupabase();
    expect((await get(PETS_PAGE)).status).toBe(404);
  });
});

describe('the page of a treat', () => {
  it('says who it is for, with the note and the peanut butter reminder', async () => {
    mockSupabase({ treats: 20 });
    const html = await htmlOf(`/r/${biscuits.public_slug}`);
    expect(html).toContain('<h2>For dogs</h2>');
    expect(html).toContain(stringsFor('en').treatNote);
    expect(html).toContain(stringsFor('en').treatPeanutButter);
    expect(html).toContain('made with pumpkin puree and peanut butter. For dogs · 40 min. Full ingredients and steps.');
  });

  it('has no calories and no diet, also not in its structured data', async () => {
    mockSupabase({ treats: 20 });
    const html = await htmlOf(`/r/${biscuits.public_slug}`);
    const schema = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)![1]);
    expect(schema['@type']).toBe('Recipe');
    expect(schema).not.toHaveProperty('nutrition');
    expect(schema).not.toHaveProperty('suitableForDiet');
    expect(schema.keywords).toBe('Treats for dogs and cats');
    expect(html).not.toMatch(/calories|Cal \/ serving|vegan|gluten/i);
  });

  it('goes with treats for the same pet, and links to its own collection only', async () => {
    const asked = mockSupabase({ treats: 20 });
    const html = await htmlOf(`/r/${biscuits.public_slug}`);
    expect(lists(asked).some((url) => url.includes('treat_for=ov.{"dog"}'))).toBe(true);
    expect(lists(asked).some((url) => url.includes('treat_for=is.null') || url.includes('tags=ov'))).toBe(false);
    expect(html.match(/href="\/recipes\/[^"]+"/g)).toEqual([`href="${PETS_PAGE}"`]);
    expect(collectionsFor(biscuits)).toEqual([PET_TREATS]);
  });

  it('keeps the reminder for recipes that have peanut butter, and for dogs', () => {
    const page = (more: Partial<HubRecipe>) => renderSharePage({ ...biscuits, ...more }, 'AbCdEfGhIjKlMnOpQrStUv_-');
    const reminder = stringsFor('en').treatPeanutButter;
    expect(page({})).toContain(reminder);
    expect(page({ treat_for: ['dog', 'cat'] })).toContain(reminder);
    expect(page({ treat_for: ['cat'] })).not.toContain(reminder);
    expect(page({ ingredients: [{ name: 'tuna' }, null, { name: 7 }] })).not.toContain(reminder);
    expect(page({ treat_for: null })).not.toContain(stringsFor('en').treatNote);
  });

  it('uses the apps’ words', () => {
    const locales = { en, es, he, ru, ar };
    for (const lang of PAGE_LANGUAGES) {
      const s = stringsFor(lang);
      const app = locales[lang].petTreats;
      expect([s.forDogs, s.forCats, s.forBoth]).toEqual([app.for.dog, app.for.cat, app.for.both]);
      expect([s.treatNote, s.treatPeanutButter]).toEqual([app.note, app.peanutButter]);
      expect(textOf(PET_TREATS, lang).name).toBe(app.title);
    }
  });
});

describe('before the migration has run', () => {
  it('shows every page as it was, for a minute at most in a cache', async () => {
    mockSupabase({ migrated: false });
    for (const path of ['/recipes/', '/recipes/all/', '/he/recipes/vegan-dinners/', `/r/${pasta.public_slug}`]) {
      const response = await get(path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get('Cache-Control'), path).toBe('public, max-age=60');
      const html = await response.text();
      expect(html, path).toContain('href="/r/pasta-16dcf08bfa53"');
      expect(html, path).not.toContain('dog-and-cat-treats');
    }
    for (const path of ['/sitemap-recipes.xml', '/sitemap-recipes-he.xml']) expect((await get(path)).status, path).toBe(200);
  });

  it('has no treats, rather than every recipe as one', async () => {
    const asked = mockSupabase({ migrated: false });
    const response = await get(PETS_PAGE);
    expect(response.status).toBe(404);
    expect(asked).toHaveLength(1);
  });

  it('does not drop the filter for another kind of error', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ code: 'PGRST100', message: 'failed to parse filter' }), { status: 400 }));
    vi.stubGlobal('fetch', fetchMock);
    expect((await get('/recipes/snacks/')).status).toBe(503);
    // The list, and whether there are treats to link to: each asked once.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
