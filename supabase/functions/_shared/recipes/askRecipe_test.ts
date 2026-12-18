// npx deno test -A --no-lock supabase/functions/_shared/recipes/askRecipe_test.ts

import { assertEquals, assertStringIncludes, assertThrows } from 'jsr:@std/assert@1';

import { HttpError } from '../core/httpError.ts';
import type { LlmRecipe } from '../extraction/recipeExtraction.ts';
import { browserUrl, GROUNDING, parseAskDemoRequest, sanitizeReading, toPreviewRecipe, writePrompt } from './askRecipe.ts';

Deno.test('a read request keeps the ask and its answers, cleaned', () => {
  const request = parseAskDemoRequest({
    action: 'read',
    language: 'he',
    ask: '  משהו טעים‏ לשישי ',
    answers: [{ question: 'בשרי או חלבי?', answer: 'בשרי' }, { question: 'Empty' }, 'junk'],
  });
  assertEquals(request, {
    action: 'read',
    language: 'he',
    ask: 'משהו טעים לשישי',
    answers: [{ question: 'בשרי או חלבי?', answer: 'בשרי' }],
  });
});

Deno.test('an unknown language is English, and an ask is cut at 500 characters', () => {
  const request = parseAskDemoRequest({ action: 'read', language: 'xx', ask: 'a'.repeat(600) });
  assertEquals(request.action === 'read' && [request.language, request.ask.length], ['en', 500]);
});

Deno.test('an unknown action or a missing ask is a 400', () => {
  for (const body of [{ action: 'cook' }, { action: 'read', ask: '  ' }, { action: 'search' }, { action: 'draw' }, null]) {
    const error = assertThrows(() => parseAskDemoRequest(body), HttpError);
    assertEquals(error.status, 400);
  }
});

Deno.test('the writer gets at most three sources, each with a host and a recipe', () => {
  const sources = [
    { host: 'no-recipe.example', recipe: '' },
    ...Array.from({ length: 5 }, (_, i) => ({ host: `site${i}.example`, recipe: `Ingredients:\nitem ${i}`, rating: { value: 5, count: 1 } })),
  ];
  const request = parseAskDemoRequest({ action: 'write', ask: 'sabich', dish: 'Sabich', language: 'en', sources });
  if (request.action !== 'write') throw new Error('expected write');
  assertEquals(request.sources.length, GROUNDING);
  assertEquals(request.sources.map((s) => s.host), ['site0.example', 'site1.example', 'site2.example']);
  // The app's ratings aren't trusted; the writer doesn't need them.
  assertEquals(request.sources.every((s) => s.rating === null), true);
});

Deno.test("the writer's message has the language, the ask, the answers and every source", () => {
  const prompt = writePrompt({
    action: 'write',
    ask: 'Something for Friday',
    dish: 'Roast chicken',
    language: 'he',
    answers: [{ question: 'Meat or dairy?', answer: 'Meat' }],
    sources: [{ url: '', host: 'foodsdictionary.co.il', israeli: true, title: 'עוף בתנור', rating: null, recipe: 'Ingredients:\nעוף' }],
  });
  assertStringIncludes(prompt, 'language code "he"');
  assertStringIncludes(prompt, '"Something for Friday"');
  assertStringIncludes(prompt, '"answer":"Meat"');
  assertStringIncludes(prompt, '--- SOURCE 1: foodsdictionary.co.il (עוף בתנור) ---\nIngredients:\nעוף');
  assertStringIncludes(writePrompt({ action: 'write', ask: 'x', dish: '', language: 'en', answers: [], sources: [] }), '(no sources found)');
});

Deno.test('a reading of an open ask keeps up to three clean questions', () => {
  const reading = sanitizeReading({
    verdict: 'ask',
    dish: '',
    query: '',
    questions: [
      { question: 'Meat or veg?', options: ['Meat', 'Veg'] },
      { question: 'How long?', options: ['20 min', '1 hour'] },
      { question: 'Style?', options: ['Israeli', 'Italian'] },
      { question: 'Fourth?', options: ['A', 'B'] },
    ],
  });
  assertEquals(reading.verdict, 'ask');
  assertEquals(reading.questions.length, 3);
});

Deno.test('a reading never asks without questions, and an unknown verdict means write the recipe', () => {
  assertEquals(sanitizeReading({ verdict: 'ask', questions: [] }).verdict, 'recipe');
  assertEquals(sanitizeReading({ verdict: 'maybe', dish: 'Sabich', query: 'sabich recipe' }), {
    verdict: 'recipe',
    dish: 'Sabich',
    query: 'sabich recipe',
    questions: [],
  });
  assertEquals(sanitizeReading({ verdict: 'refuse', questions: [{ question: 'Q?', options: ['a', 'b'] }] }).questions, []);
  assertEquals(sanitizeReading(null).verdict, 'recipe');
});

const written: LlmRecipe = {
  found_recipe: true,
  source_language: 'he',
  title: 'סביח',
  servings: 3,
  ingredients: [{ name: 'חציל', quantity: 1, unit: '' }],
  instructions: [{ step: 1, text: 'מטגנים.' }],
  calories: 2230,
  estimated_time_minutes: 90,
  tags: ['israeli'],
};

Deno.test('a written recipe opens in the preview as a full, invented recipe', () => {
  assertEquals(toPreviewRecipe(written, 'he'), {
    title: 'סביח',
    platform: 'unknown',
    extraction_status: 'full',
    extraction_source: 'invented',
    source_language: 'he',
    servings: 3,
    calories: 2230,
    estimated_time_minutes: 90,
    tags: ['israeli'],
    ingredients: written.ingredients,
    instructions: written.instructions,
  });
});

Deno.test('no recipe, no title, no ingredients or no steps means nothing to preview', () => {
  assertEquals(toPreviewRecipe({ ...written, found_recipe: false }, 'he'), null);
  assertEquals(toPreviewRecipe({ ...written, title: ' ' }, 'he'), null);
  assertEquals(toPreviewRecipe({ ...written, ingredients: [] }, 'he'), null);
  assertEquals(toPreviewRecipe({ ...written, instructions: [] }, 'he'), null);
});

Deno.test("local storage URLs point at 127.0.0.1; production URLs don't change", () => {
  assertEquals(
    browserUrl('http://kong:8000/storage/v1/object/public/recipe-thumbnails/ask-demo/a.png'),
    'http://127.0.0.1:54321/storage/v1/object/public/recipe-thumbnails/ask-demo/a.png',
  );
  const prod = 'https://abc.supabase.co/storage/v1/object/public/recipe-thumbnails/ask-demo/a.png';
  assertEquals(browserUrl(prod), prod);
});
