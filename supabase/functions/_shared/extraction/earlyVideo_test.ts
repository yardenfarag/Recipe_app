// npx deno test -A --no-lock supabase/functions/_shared/extraction/earlyVideo_test.ts
//
// The clip downloads before the video step is reached, and on a `partial` route the video is read alongside the
// text call (Dec 2026). These check that the two run side by side, that a video nobody needs is given up, and that
// a clip's room in the worker's budget always goes back.

import { assert, assertEquals } from 'jsr:@std/assert@1';

import { downloadsVideoEarly, readsVideoAlongsideText } from '../llm/jev.ts';
import {
  beginVideoDownload,
  buildTextContext,
  type ExtractInput,
  extractRecipeWithLadder,
  type LlmRecipe,
  prefersVideoRecipe,
} from './recipeExtraction.ts';
import { prefetchVideo } from './videoInput.ts';
import { videoMemory } from './videoMemory.ts';

// A public IP literal, so safeFetch needs no DNS lookup.
const CLIP_URL = 'https://93.184.216.34/clip.mp4';
const CLIP = new Uint8Array(2_000);

const POST: ExtractInput = {
  platform: 'instagram',
  sourceUrl: 'https://www.instagram.com/reel/ABC123/',
  videoUrl: CLIP_URL,
  durationSeconds: 30,
  description: 'Creamy tomato pasta: pasta, tomatoes, cream, garlic',
  topComments: [],
};

const FULL = {
  found_recipe: true,
  source_language: 'en',
  title: 'Creamy tomato pasta',
  servings: 2,
  ingredients: [{ name: 'pasta', amount: '200 g' }],
  instructions: [{ step: 1, text: 'Boil the pasta.' }],
};
const PARTIAL = { ...FULL, instructions: [] };

/** Lets pending promise callbacks run. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function until(condition: () => boolean, what: string) {
  for (let i = 0; i < 200; i++) {
    if (condition()) return;
    await tick();
  }
  throw new Error(`never happened: ${what}`);
}

function completion(recipe: unknown): Response {
  return Response.json({
    model: 'test/model',
    choices: [{ message: { content: JSON.stringify(recipe) }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150, cost: 0.001 },
  });
}

type ModelCall = {
  kind: 'text' | 'video';
  answer: (recipe: unknown) => void;
  /** True once the caller gave the call up. */
  givenUp: () => boolean;
};

/**
 * Replaces fetch: the clip downloads at once (or never, with `clipHangs`), and each model call waits until the test
 * answers it. A call the caller gives up rejects like a real aborted fetch.
 */
async function withStubs(
  run: (seen: { calls: ModelCall[]; clipDownloads: () => number }) => Promise<void>,
  options: { clipHangs?: boolean } = {},
) {
  const realFetch = globalThis.fetch;
  const realKey = Deno.env.get('OPENROUTER_API_KEY');
  Deno.env.set('OPENROUTER_API_KEY', 'test-key');
  const calls: ModelCall[] = [];
  let clipDownloads = 0;

  const waitFor = (signal: AbortSignal | null | undefined, reject: (reason: unknown) => void) =>
    signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });

  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === CLIP_URL) {
      clipDownloads++;
      if (options.clipHangs) return new Promise<Response>((_, reject) => waitFor(init?.signal, reject));
      return Promise.resolve(new Response(CLIP, { headers: { 'content-type': 'video/mp4' } }));
    }
    const raw = init?.body instanceof Uint8Array ? new TextDecoder().decode(init.body) : String(init?.body ?? '{}');
    const kind = raw.includes('"video_url"') ? 'video' : 'text';
    let givenUp = false;
    return new Promise<Response>((resolve, reject) => {
      init?.signal?.addEventListener('abort', () => (givenUp = true), { once: true });
      waitFor(init?.signal, reject);
      calls.push({ kind, answer: (recipe) => resolve(completion(recipe)), givenUp: () => givenUp });
    });
  }) as typeof fetch;

  try {
    await run({ calls, clipDownloads: () => clipDownloads });
  } finally {
    globalThis.fetch = realFetch;
    if (realKey === undefined) Deno.env.delete('OPENROUTER_API_KEY');
    else Deno.env.set('OPENROUTER_API_KEY', realKey);
  }
}

Deno.test('the routes that download the clip early, and the one that reads the video alongside the text', () => {
  assertEquals(downloadsVideoEarly('full_recipe_in_text', false), false);
  assertEquals(downloadsVideoEarly('partial', false), true);
  assertEquals(downloadsVideoEarly('needs_video', false), true);
  // Low confidence, a router error, or a post with no text to route.
  assertEquals(downloadsVideoEarly(null, false), true);
  assertEquals(downloadsVideoEarly('no_recipe', false), false);
  assertEquals(downloadsVideoEarly('no_recipe', true), true);

  assertEquals(readsVideoAlongsideText('partial'), true);
  for (const route of ['full_recipe_in_text', 'needs_video', 'no_recipe', null] as const) {
    assertEquals(readsVideoAlongsideText(route), false);
  }
});

Deno.test('no early download without a clip to fetch: no video, YouTube, too long, a web page', () => {
  assertEquals(prefetchVideo({ platform: 'instagram' }), null);
  assertEquals(prefetchVideo({ platform: 'youtube', videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }), null);
  assertEquals(prefetchVideo({ platform: 'instagram', videoUrl: CLIP_URL, durationSeconds: 3_600 }), null);
  assertEquals(beginVideoDownload({ ...POST, platform: 'web' }), null);
  // Too little time left for the video step to use it.
  assertEquals(beginVideoDownload(POST, Date.now() + 10_000), null);
  assertEquals(videoMemory.held, 0);
});

Deno.test('an early download that is discarded stops, and gives its room back', async () => {
  await withStubs(async ({ clipDownloads }) => {
    const clip = prefetchVideo(POST);
    assert(clip);
    await until(() => clipDownloads() === 1, 'the download started');
    assert(videoMemory.held > 0);
    assertEquals(clip.finishedAt(), null);

    clip.discard();
    assertEquals((await clip.download).part, null);
    assertEquals(videoMemory.held, 0);
  }, { clipHangs: true });
});

Deno.test('a discarded download that had already landed gives its room back too', async () => {
  await withStubs(async () => {
    const clip = prefetchVideo(POST);
    assert(clip);
    assert((await clip.download).part);
    assertEquals(videoMemory.held, CLIP.byteLength);
    assert(clip.finishedAt() !== null);

    clip.discard();
    await tick();
    assertEquals(videoMemory.held, 0);
  });
});

Deno.test('partial route: the video is read alongside the text call, and its answer is used', async () => {
  await withStubs(async ({ calls, clipDownloads }) => {
    const ladder = extractRecipeWithLadder(POST, {
      pendingVideo: beginVideoDownload(POST),
      videoAlongsideText: true,
    });
    // Both calls are out before either has answered.
    await until(() => calls.length === 2, 'the text and video calls were both sent');
    assertEquals(calls.map((c) => c.kind).sort(), ['text', 'video']);

    calls.find((c) => c.kind === 'text')!.answer(PARTIAL);
    calls.find((c) => c.kind === 'video')!.answer(FULL);
    const result = await ladder;

    assertEquals(result.source, 'video');
    assertEquals(result.videoAlongsideText, 'used');
    assertEquals(result.recipe.instructions.length, 1);
    assertEquals(result.usages.length, 2);
    assert(result.timings?.text_ms !== undefined);
    assert(result.timings?.video_ms !== undefined);
    assert(result.timings?.video_download_ms !== undefined);
    assertEquals(clipDownloads(), 1);
    assertEquals(videoMemory.held, 0);
  });
});

Deno.test('partial route: a whole recipe in the text gives the video call up', async () => {
  await withStubs(async ({ calls }) => {
    const ladder = extractRecipeWithLadder(POST, {
      pendingVideo: beginVideoDownload(POST),
      videoAlongsideText: true,
    });
    await until(() => calls.length === 2, 'the text and video calls were both sent');
    const video = calls.find((c) => c.kind === 'video')!;

    calls.find((c) => c.kind === 'text')!.answer(FULL);
    const result = await ladder;

    assertEquals(result.source, 'description');
    assertEquals(result.videoAlongsideText, 'discarded');
    assertEquals(result.usages.length, 1);
    assert(video.givenUp());
    await tick();
    assertEquals(videoMemory.held, 0);
  });
});

Deno.test('any other route: the clip downloads early, but the video call waits for the text', async () => {
  await withStubs(async ({ calls, clipDownloads }) => {
    const ladder = extractRecipeWithLadder(POST, { pendingVideo: beginVideoDownload(POST) });
    await until(() => calls.length === 1 && clipDownloads() === 1, 'the text call was sent and the clip fetched');
    await tick();
    assertEquals(calls.map((c) => c.kind), ['text']);

    calls[0].answer(PARTIAL);
    await until(() => calls.length === 2, 'the video call was sent');
    calls[1].answer(FULL);
    const result = await ladder;

    assertEquals(result.source, 'video');
    assertEquals(result.videoAlongsideText, undefined);
    // The early download is the one the video step used: the clip isn't fetched twice.
    assertEquals(clipDownloads(), 1);
    assertEquals(videoMemory.held, 0);
  });
});

Deno.test('any other route: a whole recipe in the text discards the clip without a video call', async () => {
  await withStubs(async ({ calls }) => {
    const ladder = extractRecipeWithLadder(POST, { pendingVideo: beginVideoDownload(POST) });
    await until(() => calls.length === 1, 'the text call was sent');
    calls[0].answer(FULL);
    const result = await ladder;

    assertEquals(result.source, 'description');
    assertEquals(result.videoAlongsideText, undefined);
    assertEquals(calls.length, 1);
    await tick();
    assertEquals(videoMemory.held, 0);
  });
});

Deno.test('with no early download the ladder fetches the clip itself, as before', async () => {
  await withStubs(async ({ calls, clipDownloads }) => {
    // Asked to read alongside, but with no clip on its way there is nothing to read yet: text first.
    const ladder = extractRecipeWithLadder(POST, { videoAlongsideText: true });
    await until(() => calls.length === 1, 'the text call was sent');
    assertEquals(clipDownloads(), 0);

    calls[0].answer(PARTIAL);
    await until(() => calls.length === 2, 'the video call was sent');
    calls[1].answer(FULL);
    const result = await ladder;

    assertEquals(result.source, 'video');
    assertEquals(result.videoAlongsideText, undefined);
    assertEquals(clipDownloads(), 1);
    assertEquals(videoMemory.held, 0);
  });
});

// A caption that lists the ingredients and stops after a step or two (PIN-231): the text call says so itself.
const STOPS_EARLY = { ...FULL, steps_finish_the_dish: false, missing_from_steps: 'the sauce, and putting it together' };
const FROM_VIDEO = {
  ...FULL,
  instructions: [{ step: 1, text: 'Boil the pasta.' }, { step: 2, text: 'Stir it into the sauce.' }],
};

Deno.test('a text recipe whose steps stop early: the video is read, and its recipe used', async () => {
  await withStubs(async ({ calls }) => {
    const ladder = extractRecipeWithLadder(POST, { pendingVideo: beginVideoDownload(POST) });
    await until(() => calls.length === 1, 'the text call was sent');
    calls[0].answer(STOPS_EARLY);
    await until(() => calls.length === 2, 'the video call was sent');
    assertEquals(calls[1].kind, 'video');
    calls[1].answer(FROM_VIDEO);
    const result = await ladder;

    assertEquals(result.source, 'video');
    assertEquals(result.unfinishedText, 'video');
    assertEquals(result.recipe.instructions.length, 2);
    assertEquals(result.usages.length, 2);
    assertEquals(videoMemory.held, 0);
  });
});

Deno.test('a text recipe whose steps stop early is kept when the video gives nothing better', async () => {
  await withStubs(async ({ calls }) => {
    const ladder = extractRecipeWithLadder(POST, { pendingVideo: beginVideoDownload(POST) });
    await until(() => calls.length === 1, 'the text call was sent');
    calls[0].answer(STOPS_EARLY);
    await until(() => calls.length === 2, 'the video call was sent');
    calls[1].answer(PARTIAL);
    const result = await ladder;

    assertEquals(result.source, 'description');
    assertEquals(result.unfinishedText, 'text');
    assertEquals(result.recipe.title, FULL.title);
    // The verdict is about this read, not part of the recipe.
    assertEquals('steps_finish_the_dish' in result.recipe, false);
    assertEquals('missing_from_steps' in result.recipe, false);
  });
});

Deno.test('a text recipe whose steps stop early is kept when there is no time for the video', async () => {
  await withStubs(async ({ calls }) => {
    const ladder = extractRecipeWithLadder(POST, { deadlineAt: Date.now() + 20_000 });
    await until(() => calls.length === 1, 'the text call was sent');
    calls[0].answer(STOPS_EARLY);
    const result = await ladder;

    assertEquals(result.source, 'description');
    assertEquals(result.unfinishedText, 'text');
    assertEquals(calls.length, 1);
  });
});

Deno.test('a body scrub: whichever reader says it is not for eating, the answer carries it', async () => {
  const NOTHING = { ...FULL, found_recipe: false, title: '', ingredients: [], instructions: [] };
  for (const [text, video, expected] of [[true, false, true], [false, true, true], [false, false, undefined]]) {
    await withStubs(async ({ calls }) => {
      const ladder = extractRecipeWithLadder(POST, { pendingVideo: beginVideoDownload(POST) });
      await until(() => calls.length === 1, 'the text call was sent');
      calls[0].answer({ ...NOTHING, not_for_eating: text });
      await until(() => calls.length === 2, 'the video call was sent');
      calls[1].answer({ ...NOTHING, not_for_eating: video });
      const { recipe } = await ladder;
      assertEquals(recipe.found_recipe, false);
      assertEquals(recipe.not_for_eating, expected);
    });
  }
});

Deno.test('with nothing to watch, the text call is not asked about its steps', async () => {
  await withStubs(async ({ calls }) => {
    for (const input of [{ ...POST, videoUrl: undefined }, { ...POST, durationSeconds: 3_600 }]) {
      const before = calls.length;
      const ladder = extractRecipeWithLadder(input);
      await until(() => calls.length === before + 1, 'the text call was sent');
      calls[before].answer(STOPS_EARLY);
      const result = await ladder;

      assertEquals(result.source, 'description');
      assertEquals(result.unfinishedText, undefined);
      assertEquals(calls.length, before + 1);
    }
  });
});

Deno.test('the video replaces a written recipe only when it is whole and kept the ingredient list', () => {
  const recipe = (ingredients: number, steps: number) => ({
    ...FULL,
    ingredients: Array.from({ length: ingredients }, () => ({ name: 'pasta' })),
    instructions: Array.from({ length: steps }, (_, i) => ({ step: i + 1, text: 'Stir.' })),
  }) as unknown as LlmRecipe;

  assertEquals(prefersVideoRecipe(recipe(9, 8), recipe(10, 2)), true);
  assertEquals(prefersVideoRecipe(recipe(6, 8), recipe(10, 2)), false);
  assertEquals(prefersVideoRecipe(recipe(10, 0), recipe(10, 2)), false);
  // The text had no steps at all: any answer with as many parts will do, as before.
  assertEquals(prefersVideoRecipe(recipe(3, 4), recipe(10, 0)), true);
});

Deno.test("the creator's comment is read to the end, and other people's comments are cut short", () => {
  const method = `${'Mix the dough. '.repeat(90)}Bake at 430°F for 18 minutes.`;
  const context = buildTextContext(
    { ...POST, topComments: [{ text: `${'So good! '.repeat(90)}THE END`, isCreator: false }, { text: method, isCreator: true }] },
    { comments: true },
  );
  assert(context.includes("1. (from the video's creator) Mix the dough."));
  assert(context.includes('Bake at 430°F for 18 minutes.'));
  assertEquals(context.includes('THE END'), false);
});
