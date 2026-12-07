import { assertEquals } from 'jsr:@std/assert@1';

import { completion, withModel } from '../testing/applianceModelStub.ts';
import {
  canonicalOriginalUrl,
  comingSoonBody,
  fetchPlatformMeta,
  fetchPostPicture,
  inventFromSource,
  invalidLinkBody,
  resolveThumbnail,
} from './inventLink.ts';

Deno.test('a link that is not live: unknown, or coming soon with the platform capitalised', () => {
  assertEquals(comingSoonBody('unknown'), {
    status: 'coming_soon',
    platform: 'unknown',
    message:
      "We couldn't recognize that link. Try a YouTube, Instagram, TikTok, Facebook, Pinterest, or recipe website link.",
  });
  assertEquals(
    // deno-lint-ignore no-explicit-any
    comingSoonBody('x' as any).message,
    "X support is coming soon — we're starting with YouTube.",
  );
});

Deno.test('a YouTube, Instagram or Pinterest link with no id is invalid; others pass', () => {
  assertEquals(invalidLinkBody('youtube', null)?.message, "That doesn't look like a valid YouTube video link.");
  assertEquals(invalidLinkBody('instagram', null)?.code, 'invalid_url');
  assertEquals(invalidLinkBody('pinterest', null), {
    status: 'failed',
    platform: 'pinterest',
    code: 'invalid_url',
    message: "That doesn't look like a Pinterest pin. Open the pin and share it.",
  });
  assertEquals(invalidLinkBody('youtube', 'abc'), null);
  assertEquals(invalidLinkBody('tiktok', null), null);
  assertEquals(invalidLinkBody('web', null), null);
});

Deno.test('original URL: canonical per platform, the resolved Facebook link, else the link trimmed', () => {
  assertEquals(canonicalOriginalUrl('youtube', 'abc', 'https://youtu.be/abc'), 'https://www.youtube.com/watch?v=abc');
  assertEquals(canonicalOriginalUrl('facebook', null, 'https://fb.watch/x', ' https://www.facebook.com/reel/1 '), 'https://www.facebook.com/reel/1');
  assertEquals(canonicalOriginalUrl('web', null, '  https://example.com/r  '), 'https://example.com/r');
});

Deno.test('a YouTube cover: the meta thumbnail, else the video thumbnail', async () => {
  assertEquals(await resolveThumbnail('youtube', 'abc', { topComments: [], thumbnailUrl: 'https://t/1.jpg' }), 'https://t/1.jpg');
  assertEquals(await resolveThumbnail('youtube', null, { topComments: [] }), null);
  assertEquals(await resolveThumbnail('web', null, { topComments: [] }), null);
});

Deno.test('no meta to fetch for a YouTube link without an id or an unknown platform', async () => {
  assertEquals(await fetchPlatformMeta('youtube', 'https://youtube.com', null), { topComments: [] });
  assertEquals(await fetchPlatformMeta('photo', '', null), { topComments: [] });
});

Deno.test('no post picture when there is no thumbnail', async () => {
  assertEquals(await fetchPostPicture('instagram', 'abc', { topComments: [] }), null);
  assertEquals(await fetchPostPicture('tiktok', null, null), null);
});

Deno.test('a photo is invented by the photo model, with no link, cover or scrape cost', async () => {
  const recipe = {
    found_recipe: true,
    source_language: 'en',
    title: 'Pan-seared steak',
    servings: 2,
    ingredients: [{ name: 'ribeye steak', quantity: 1, unit: '' }],
    instructions: [{ step: 1, text: 'Sear the steak.' }],
  };
  await withModel([completion(recipe)], async ({ calls }) => {
    const invented = await inventFromSource({
      platform: 'photo',
      ladderPlatform: 'photo',
      postPictureOnly: false,
      url: '',
      contentId: null,
      meta: null,
      imageBase64: 'a'.repeat(100),
      imageMime: 'image/png',
      language: 'en',
      clarificationReply: { answers: [{ question: 'Which cut?', answer: 'Ribeye', other: false }], skipped: false },
    });
    assertEquals(calls.length, 1);
    assertEquals(JSON.stringify(calls[0]).includes('Ribeye'), true);
    assertEquals(invented.llmRecipe.title, 'Pan-seared steak');
    assertEquals(invented.usages.length, 1);
    assertEquals(
      [invented.originalUrl, invented.imageUrl, invented.sourceVideoUrl, invented.scrapeCredits, invented.durationSeconds],
      [null, null, null, 0, undefined],
    );
    assertEquals(invented.videoSkippedReason, undefined);
  });
});
