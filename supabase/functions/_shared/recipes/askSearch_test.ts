// npx deno test -A --no-lock supabase/functions/_shared/recipes/askSearch_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import { braveHits, braveUrl, hostOf, readRating, recipeText, score, type Source, text } from './askSearch.ts';

Deno.test('a Hebrew search asks Brave for Hebrew results everywhere, 8 of them', () => {
  const url = new URL(braveUrl('סביח מתכון', 'he'));
  assertEquals(url.searchParams.get('q'), 'סביח מתכון');
  assertEquals(url.searchParams.get('search_lang'), 'he');
  assertEquals(url.searchParams.get('country'), 'ALL');
  assertEquals(url.searchParams.get('count'), '8');
});

Deno.test("Brave's results keep only https links, with their titles as plain text", () => {
  const hits = braveHits({
    web: {
      results: [
        { url: 'https://www.10dakot.co.il/sabich', title: '<strong>סביח</strong> ביתי' },
        { url: 'http://insecure.example/recipe', title: 'Old' },
        { url: 42 },
        { title: 'No link' },
      ],
    },
  });
  assertEquals(hits, [{ url: 'https://www.10dakot.co.il/sabich', title: 'סביח ביתי' }]);
  assertEquals(braveHits({ error: 'rate limited' }), []);
});

Deno.test('a host drops www and is lower case', () => {
  assertEquals(hostOf('https://WWW.Mako.co.il/food'), 'mako.co.il');
  assertEquals(hostOf('not a url'), '');
});

Deno.test('a rating needs stars from 3.5 up and a count above zero', () => {
  assertEquals(readRating({ aggregateRating: { ratingValue: '4.8', ratingCount: '8' } }), { value: 4.8, count: 8 });
  assertEquals(readRating({ aggregateRating: [{ ratingValue: 4.5, reviewCount: 12 }] }), { value: 4.5, count: 12 });
  assertEquals(readRating({ aggregateRating: { ratingValue: '4,6', ratingCount: 9 } }), { value: 4.6, count: 9 });
  // food.walla.co.il's sabich: 1.5 stars is not a best-loved version.
  assertEquals(readRating({ aggregateRating: { ratingValue: 1.5, ratingCount: 3 } }), null);
  assertEquals(readRating({ aggregateRating: { ratingValue: 5, ratingCount: 0 } }), null);
  assertEquals(readRating({}), null);
});

Deno.test('JSON-LD steps, sections and lists become plain lines', () => {
  assertEquals(text('Fry the <b>eggplant</b>\n  well'), 'Fry the eggplant well');
  assertEquals(
    text([
      { '@type': 'HowToSection', name: 'Tahini', itemListElement: [{ '@type': 'HowToStep', text: 'Whisk the tahini.' }] },
      { '@type': 'HowToStep', text: 'Fill the pita.' },
    ]),
    'Whisk the tahini.\nFill the pita.',
  );
});

Deno.test("a page's recipe is read as title, yield, time, ingredients and steps", () => {
  const recipe = recipeText({
    name: 'סביח',
    recipeYield: '3 מנות',
    totalTime: 'PT30M',
    recipeIngredient: ['פיתה', 'חציל'],
    recipeInstructions: [{ '@type': 'HowToStep', text: 'מטגנים את החציל.' }],
  });
  assertEquals(recipe, 'Title: סביח\nYield: 3 מנות\nTotal time: PT30M\nIngredients:\nפיתה\nחציל\nSteps:\nמטגנים את החציל.');
  assertEquals(recipeText({ name: 'Just a photo', recipeIngredient: [] }), null);
});

Deno.test('rated recipes rank first, weighted by how many people rated, then unrated recipes, then plain pages', () => {
  const page = (host: string, rating: Source['rating'], recipe?: string): Source => ({
    url: `https://${host}/`,
    host,
    israeli: false,
    title: '',
    rating,
    ...(recipe ? { recipe } : {}),
  });
  const sources = [
    page('article.example', null),
    page('unrated.example', null, 'r'),
    page('few.example', { value: 5, count: 2 }, 'r'),
    page('many.example', { value: 4.8, count: 5201 }, 'r'),
  ];
  assertEquals(sources.sort((a, b) => score(b) - score(a)).map((s) => s.host), [
    'many.example',
    'few.example',
    'unrated.example',
    'article.example',
  ]);
});
