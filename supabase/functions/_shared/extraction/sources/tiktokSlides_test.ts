// npx deno test -A --no-lock supabase/functions/_shared/extraction/sources/tiktokSlides_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import { fetchSlides } from '../slides.ts';
import { tiktokSlideUrls } from './tiktok.ts';

const CDN = 'https://p16-common-sign.tiktokcdn-us.com/tos-alisg-i-photomode/abc';

// The shape ScrapeCreators returned for a photo post (aweme_type 150, content_type multi_photo) on 2026-12-10.
const slide = (id: string, ...exts: string[]) => ({
  display_image: {
    url_list: exts.map((ext) => `${CDN}${id}~tplv-photomode-shrink-v1:1080:0:q80.${ext}?x-expires=1&x-signature=abc`),
  },
});

Deno.test('tiktokSlideUrls: every slide in order, as the JPEG when HEIC is listed first', () => {
  const urls = tiktokSlideUrls({ image_post_info: { images: [slide('1', 'heic', 'jpeg'), slide('2', 'heic', 'jpeg')] } });
  assertEquals(urls.length, 2);
  assertEquals(urls.every((url) => url.includes('.jpeg?')), true);
  assertEquals(urls[0].includes('abc1'), true);
  assertEquals(urls[1].includes('abc2'), true);
});

Deno.test('tiktokSlideUrls: a slide with only HEIC is left out; a video post has no slides', () => {
  assertEquals(tiktokSlideUrls({ image_post_info: { images: [slide('1', 'heic'), slide('2', 'webp')] } }).length, 1);
  assertEquals(tiktokSlideUrls({ video: { duration: 30_000 } }), []);
  assertEquals(tiktokSlideUrls({ image_post_info: {} }), []);
});

// Public IP literals, so safeFetch needs no DNS lookup.
const SLIDE = (n: number) => `https://93.184.216.34/slide${n}.jpeg`;

Deno.test('fetchSlides: keeps the pictures that load, in order, and drops the rest', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = ((url: string | URL | Request) => {
    const href = String(url);
    if (href.endsWith('slide2.jpeg')) return Promise.resolve(new Response('gone', { status: 404 }));
    if (href.endsWith('slide3.jpeg')) {
      return Promise.resolve(new Response(new Uint8Array(500), { headers: { 'content-type': 'image/heic' } }));
    }
    return Promise.resolve(
      new Response(new Uint8Array(500).fill(Number(href.at(-6))), { headers: { 'content-type': 'image/jpeg' } }),
    );
  }) as typeof fetch;
  try {
    const slides = await fetchSlides([SLIDE(1), SLIDE(2), SLIDE(3), SLIDE(4)]);
    assertEquals(slides.map((s) => s.mimeType), ['image/jpeg', 'image/jpeg']);
    // Slide 1's bytes are all 1, slide 4's all 4: the order is kept.
    assertEquals(atob(slides[0].imageBase64).charCodeAt(0), 1);
    assertEquals(atob(slides[1].imageBase64).charCodeAt(0), 4);
  } finally {
    globalThis.fetch = real;
  }
});
