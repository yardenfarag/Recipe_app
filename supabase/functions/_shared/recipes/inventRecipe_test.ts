// npx deno test -A --no-lock supabase/functions/_shared/recipes/inventRecipe_test.ts

import { assert, assertEquals, assertFalse } from 'jsr:@std/assert@1';

import { clarificationFacts, inventRecipeFromImage, inventRecipeWithLadder } from './inventRecipe.ts';

type SentBody = { messages: { role: string; content: unknown }[] };

/** Answers every model call with an empty recipe and records the request bodies sent. */
async function withModel(fn: (sent: SentBody[]) => Promise<void>) {
  const original = globalThis.fetch;
  const key = Deno.env.get('OPENROUTER_API_KEY');
  Deno.env.set('OPENROUTER_API_KEY', 'test-key');
  const sent: SentBody[] = [];
  globalThis.fetch = ((_url: string, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    const recipe = { found_recipe: false, source_language: 'en', title: '', servings: 0, ingredients: [], instructions: [] };
    return Promise.resolve(
      Response.json({
        model: 'google/gemini-test',
        choices: [{ message: { content: JSON.stringify(recipe) }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120, cost: 0.00001 },
      }),
    );
  }) as typeof fetch;
  try {
    await fn(sent);
  } finally {
    globalThis.fetch = original;
    if (key === undefined) Deno.env.delete('OPENROUTER_API_KEY');
    else Deno.env.set('OPENROUTER_API_KEY', key);
  }
}

/** The text part of the user message. */
function userText(body: SentBody): string {
  const user = body.messages.find((m) => m.role === 'user')?.content;
  const parts = Array.isArray(user) ? user : [];
  return parts.map((p: { type?: string; text?: string }) => (p.type === 'text' ? p.text : '')).join('');
}

const PHOTO = { imageBase64: 'aGVsbG8=', mimeType: 'image/jpeg', language: 'en' };

Deno.test('clarificationFacts is empty without answers', () => {
  assertEquals(clarificationFacts([]), '');
  assertEquals(clarificationFacts([{ question: '  ', answer: 'Fish', other: false }]), '');
});

Deno.test('clarificationFacts quotes each answer as data', () => {
  const text = clarificationFacts([
    { question: "What's the protein?", answer: 'Fish', other: false },
    { question: 'How is it cooked?', answer: 'on the "grill"', other: true },
  ]);
  assert(text.includes('Treat the answers as facts about the dish'));
  assert(text.includes(`- question: "What's the protein?" answer: "Fish"`));
  assert(text.includes(String.raw`answer: "on the \"grill\""`));
});

Deno.test('clarificationFacts cuts a long typed answer before it reaches the prompt', () => {
  const text = clarificationFacts([{ question: 'Protein?', answer: 'x'.repeat(500), other: true }]);
  assert(text.includes(`"${'x'.repeat(60)}"`));
  assertFalse(text.includes('x'.repeat(61)));
});

Deno.test('without answers the photo prompt is exactly as before', async () => {
  await withModel(async (sent) => {
    await inventRecipeFromImage(PHOTO);
    await inventRecipeFromImage({ ...PHOTO, clarifications: [] });
    const before = 'Write title, ingredients, and instructions in language code "en".\nIdentify the dish in this photo and write a complete home-cook recipe.';
    assertEquals(userText(sent[0]), before);
    assertEquals(userText(sent[1]), before);
  });
});

Deno.test('with answers the photo prompt carries them', async () => {
  await withModel(async (sent) => {
    await inventRecipeFromImage({ ...PHOTO, clarifications: [{ question: "What's the protein?", answer: 'Fish', other: false }] });
    const text = userText(sent[0]);
    assert(text.startsWith('Write title, ingredients, and instructions in language code "en".'));
    assert(text.includes(`answer: "Fish"`));
  });
});

// 9 Dec 2026: a S'mores Cookies slideshow, "Easy and Delicious cookies from scratch!" as its only caption.
Deno.test('a slideshow is guessed from all its slides with the caption, in one photo-model call', async () => {
  const original = globalThis.fetch;
  const key = Deno.env.get('OPENROUTER_API_KEY');
  Deno.env.set('OPENROUTER_API_KEY', 'test-key');
  const calls: { model: string; images: number; text: string }[] = [];
  globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
    if (!String(url).includes('openrouter')) {
      return Promise.resolve(new Response(new Uint8Array(500), { headers: { 'content-type': 'image/jpeg' } }));
    }
    const body = JSON.parse(String(init?.body));
    const user = body.messages.find((m: { role: string }) => m.role === 'user')?.content ?? [];
    calls.push({
      model: body.model,
      images: user.filter((p: { type: string }) => p.type === 'image_url').length,
      text: user.map((p: { text?: string }) => p.text ?? '').join(''),
    });
    const recipe = {
      found_recipe: true,
      source_language: 'en',
      title: "S'mores Cookies",
      servings: 12,
      ingredients: [{ name: 'brown sugar', quantity: 1, unit: 'cup' }],
      instructions: [{ step: 1, text: 'Mix.' }],
    };
    return Promise.resolve(
      Response.json({
        model: body.model,
        choices: [{ message: { content: JSON.stringify(recipe) }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120, cost: 0.00001 },
      }),
    );
  }) as typeof fetch;
  try {
    const result = await inventRecipeWithLadder({
      platform: 'tiktok',
      sourceUrl: 'https://www.tiktok.com/@a/video/1',
      slideUrls: ['https://93.184.216.34/1.jpeg', 'https://93.184.216.34/2.jpeg', 'https://93.184.216.34/3.jpeg'],
      description: 'Easy and Delicious cookies from scratch!',
      topComments: [],
    });
    assertEquals(result.recipe.title, "S'mores Cookies");
    // No caption-only guess first: it would come back "full" and the slides would never be read.
    assertEquals(calls.length, 1);
    assertEquals(calls[0].images, 3);
    assert(calls[0].model.includes('claude'), `photo model, got ${calls[0].model}`);
    assert(calls[0].text.includes('Easy and Delicious cookies'), 'the caption goes with the slides');
  } finally {
    globalThis.fetch = original;
    if (key === undefined) Deno.env.delete('OPENROUTER_API_KEY');
    else Deno.env.set('OPENROUTER_API_KEY', key);
  }
});
