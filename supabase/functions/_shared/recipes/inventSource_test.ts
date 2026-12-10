// npx deno test -A --no-lock supabase/functions/_shared/recipes/inventSource_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import type { PlatformMeta } from '../extraction/platformMeta.ts';
import { MAX_VIDEO_DURATION_SECONDS } from '../extraction/videoLimits.ts';
import { inventsFromPostPicture } from './inventSource.ts';

/** The 5 Dec 2026 Instagram photo post: a picture, no caption, no comments, no video. */
const PHOTO_POST: PlatformMeta = {
  thumbnailUrl: 'https://scontent.cdninstagram.com/post.jpg',
  topComments: [],
};

Deno.test('a photo post with no text is invented from its picture', () => {
  assertEquals(inventsFromPostPicture('instagram', PHOTO_POST), true);
});

Deno.test('a video that is too long and has no text is invented from its picture', () => {
  const meta: PlatformMeta = {
    ...PHOTO_POST,
    videoUrl: 'https://cdn.example/v.mp4',
    durationSeconds: MAX_VIDEO_DURATION_SECONDS + 1,
  };
  assertEquals(inventsFromPostPicture('tiktok', meta), true);
});

Deno.test('a video the model can watch goes to the ladder', () => {
  const meta: PlatformMeta = { ...PHOTO_POST, videoUrl: 'https://cdn.example/v.mp4', durationSeconds: 45 };
  assertEquals(inventsFromPostPicture('instagram', meta), false);
});

Deno.test('a post with a caption, comments or a transcript goes to the ladder', () => {
  assertEquals(inventsFromPostPicture('instagram', { ...PHOTO_POST, description: 'Lemon chicken' }), false);
  assertEquals(
    inventsFromPostPicture('instagram', {
      ...PHOTO_POST,
      topComments: [{ text: 'recipe please', isCreator: false }],
    }),
    false,
  );
  assertEquals(inventsFromPostPicture('youtube', { ...PHOTO_POST, captions: 'today we cook' }), false);
});

Deno.test('a blank caption counts as no text', () => {
  assertEquals(inventsFromPostPicture('instagram', { ...PHOTO_POST, description: '   ' }), true);
});

Deno.test('uploaded photos, web pages and missing meta are not affected', () => {
  assertEquals(inventsFromPostPicture('photo', PHOTO_POST), false);
  assertEquals(inventsFromPostPicture('web', PHOTO_POST), false);
  assertEquals(inventsFromPostPicture('instagram', null), false);
});

Deno.test('a photo post with slides goes to the ladder, which reads every slide', () => {
  const meta: PlatformMeta = { ...PHOTO_POST, slideUrls: ['https://cdn.example/1.jpg', 'https://cdn.example/2.jpg'] };
  assertEquals(inventsFromPostPicture('tiktok', meta), false);
  assertEquals(inventsFromPostPicture('instagram', meta), false);
});
