// npx deno test -A --no-lock supabase/functions/_shared/platform_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import {
  canonicalFacebookUrl,
  canonicalPinterestUrl,
  detectPlatform,
  extractFacebookId,
  extractInstagramId,
  extractPinterestId,
  extractYouTubeId,
  isFacebookShareLink,
  isPinterestShortLink,
  LIVE_PLATFORMS,
  recipeUrlsMatch,
} from './platform.ts';

Deno.test('Facebook imports are live', () => {
  assertEquals(LIVE_PLATFORMS.includes('facebook'), true);
});

Deno.test('short domains and live streams are read like the links they stand for', () => {
  assertEquals(detectPlatform('https://instagr.am/p/C9NM7x_sM-H/'), 'instagram');
  assertEquals(extractInstagramId('https://instagr.am/p/C9NM7x_sM-H/'), 'C9NM7x_sM-H');
  assertEquals(detectPlatform('https://fb.com/reel/774239929117468'), 'facebook');
  assertEquals(
    canonicalFacebookUrl('https://fb.com/reel/774239929117468/?rdid=x'),
    'https://www.facebook.com/reel/774239929117468',
  );
  assertEquals(extractYouTubeId('https://www.youtube.com/live/dQw4w9WgXcQ?si=abc'), 'dQw4w9WgXcQ');
});

Deno.test('extractFacebookId reads the numeric id from reel, video and post URLs', () => {
  const cases: Array<[string, string | null]> = [
    ['https://www.facebook.com/reel/774239929117468', '774239929117468'],
    ['https://www.facebook.com/reel/774239929117468/?rdid=abc&share_url=x', '774239929117468'],
    ['https://www.facebook.com/watch/?v=1535656380759655', '1535656380759655'],
    ['https://m.facebook.com/video.php?v=1535656380759655', '1535656380759655'],
    ['https://www.facebook.com/somepage/videos/1535656380759655/', '1535656380759655'],
    ['https://www.facebook.com/somepage/videos/lentil-soup/1535656380759655/', '1535656380759655'],
    ['https://www.facebook.com/100063940989830/posts/1582534293887922/', '1582534293887922'],
    ['https://www.facebook.com/groups/123456789/posts/987654321098/', '987654321098'],
    ['https://www.facebook.com/groups/123456789/permalink/987654321098/', '987654321098'],
    [
      'https://www.facebook.com/permalink.php?story_fbid=1582534293887922&id=100063940989830',
      '1582534293887922',
    ],
    ['https://www.facebook.com/photo/?fbid=1582533443888007&set=a.1', '1582533443888007'],
    // Opaque: the id only comes back from the fetched post.
    ['https://www.facebook.com/share/r/1HYN8d6iBk/', null],
    ['https://www.facebook.com/share/1CdgCUGMYG/', null],
    ['https://fb.watch/abCDef123_/', null],
    ['https://www.facebook.com/somepage/posts/pfbid0aTzJhboid2YLrnUZrAfuMWBM2cVFdRn', null],
    ['https://www.facebook.com/crispykitchens', null],
    ['not a url', null],
  ];
  for (const [url, id] of cases) assertEquals(extractFacebookId(url), id, url);
});

Deno.test('isFacebookShareLink spots share links and fb.watch', () => {
  assertEquals(isFacebookShareLink('https://www.facebook.com/share/r/1HYN8d6iBk/'), true);
  assertEquals(isFacebookShareLink('https://www.facebook.com/share/1CdgCUGMYG/'), true);
  assertEquals(isFacebookShareLink('https://fb.watch/abCDef123_/'), true);
  assertEquals(isFacebookShareLink('https://www.facebook.com/reel/774239929117468'), false);
});

Deno.test('canonicalFacebookUrl drops tracking and keeps what names the post', () => {
  assertEquals(
    canonicalFacebookUrl(
      'https://www.facebook.com/reel/774239929117468/?rdid=9teNTtQuXEjwEHdm&share_url=https%3A%2F%2Fwww.facebook.com%2Fshare%2Fr%2F1HYN8d6iBk%2F',
    ),
    'https://www.facebook.com/reel/774239929117468',
  );
  assertEquals(
    canonicalFacebookUrl('https://m.facebook.com/100063940989830/posts/1582534293887922/?mibextid=wwXIfr#x'),
    'https://www.facebook.com/100063940989830/posts/1582534293887922',
  );
  assertEquals(
    canonicalFacebookUrl('http://facebook.com/watch/?v=1535656380759655&fs=e'),
    'https://www.facebook.com/watch/?v=1535656380759655',
  );
});

Deno.test('recipeUrlsMatch matches Facebook links by id', () => {
  const savedReel = 'https://www.facebook.com/reel/774239929117468';
  // A share link has no id, so the id resolved from the post is passed in.
  assertEquals(
    recipeUrlsMatch('https://www.facebook.com/share/r/1HYN8d6iBk/', '774239929117468', savedReel, 'facebook'),
    true,
  );
  assertEquals(
    recipeUrlsMatch('https://m.facebook.com/watch/?v=774239929117468', null, savedReel, 'facebook'),
    true,
  );
  assertEquals(
    recipeUrlsMatch('https://www.facebook.com/reel/1773253387059978', null, savedReel, 'facebook'),
    false,
  );
  // An unresolved share link never matches a saved reel.
  assertEquals(
    recipeUrlsMatch('https://www.facebook.com/share/r/1HYN8d6iBk/', null, savedReel, 'facebook'),
    false,
  );
  // The same share link saved as-is (id unknown) still matches itself.
  assertEquals(
    recipeUrlsMatch(
      'https://www.facebook.com/share/r/1HYN8d6iBk/?mibextid=wwXIfr',
      null,
      'https://www.facebook.com/share/r/1HYN8d6iBk',
      'facebook',
    ),
    true,
  );
  // A Facebook reel is never matched against a saved Instagram reel with another shortcode.
  assertEquals(
    recipeUrlsMatch(savedReel, '774239929117468', 'https://www.instagram.com/reel/CigMSGeD4Hd/', 'instagram'),
    false,
  );
});

Deno.test('detectPlatform recognizes Facebook hosts (PIN-66)', () => {
  for (const url of [
    'https://www.facebook.com/share/r/1HYN8d6iBk/',
    'https://www.facebook.com/share/1CdgCUGMYG/',
    'https://www.facebook.com/share/r/1A1xoSSih7/?mibextid=wwXIfr',
    'https://facebook.com/reel/1234567890123456',
    'https://m.facebook.com/watch/?v=1234567890123456',
    'https://web.facebook.com/somepage/videos/1234567890123456/',
    'https://fb.watch/abCDef123_/',
    'HTTPS://WWW.FACEBOOK.COM/share/v/1AbCdEfGhI/',
  ]) {
    assertEquals(detectPlatform(url), 'facebook', url);
  }
});

Deno.test('detectPlatform does not mistake lookalike hosts for Facebook', () => {
  assertEquals(detectPlatform('https://notfacebook.com/reel/1'), 'web');
  assertEquals(detectPlatform('https://facebook.com.evil.example/reel/1'), 'web');
  assertEquals(detectPlatform('https://fb.watch.example.com/abc'), 'web');
});

Deno.test('detectPlatform keeps the existing platforms', () => {
  assertEquals(detectPlatform('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'youtube');
  assertEquals(detectPlatform('https://www.instagram.com/reel/CigMSGeD4Hd/'), 'instagram');
  assertEquals(detectPlatform('https://vm.tiktok.com/ZMabcdef/'), 'tiktok');
  assertEquals(detectPlatform('https://www.allrecipes.com/recipe/21151/'), 'web');
  assertEquals(detectPlatform('ftp://facebook.com/reel/1'), 'unknown');
  assertEquals(detectPlatform('not a url'), 'unknown');
});

Deno.test('Pinterest imports are live', () => {
  assertEquals(LIVE_PLATFORMS.includes('pinterest'), true);
});

Deno.test('detectPlatform knows Pinterest, its country domains and pin.it, and nothing that only looks like it', () => {
  const pinterest = [
    'https://www.pinterest.com/pin/452611831329517145/',
    'https://pinterest.com/pin/452611831329517145/',
    'https://uk.pinterest.com/pin/521713938098528836/',
    'https://in.pinterest.com/pin/521713938098528836/',
    'https://www.pinterest.co.uk/pin/521713938098528836/',
    'https://www.pinterest.de/pin/521713938098528836/',
    'https://www.pinterest.com.au/pin/521713938098528836/',
    'https://www.pinterest.ru/pin/474707616995081285/sent/?invite_code=x&sender=y&sfo=1',
    'https://pin.it/53posxf7Z',
    'https://www.pinterest.com/someone/soups/',
  ];
  for (const url of pinterest) assertEquals(detectPlatform(url), 'pinterest', url);
  for (const url of [
    'https://notpinterest.com/pin/1234567/',
    'https://pinterest.com.evil.example/pin/1234567/',
    'https://pinterest-recipes.com/pin/1234567/',
    'https://pin.it.example/abc',
  ]) {
    assertEquals(detectPlatform(url), 'web', url);
  }
});

Deno.test('extractPinterestId reads the pin id from every pin URL shape', () => {
  const cases: Array<[string, string | null]> = [
    ['https://www.pinterest.com/pin/452611831329517145/', '452611831329517145'],
    ['https://www.pinterest.com/pin/452611831329517145', '452611831329517145'],
    ['https://www.pinterest.com/pin/one-pot-toblerone-cheesecake--521713938098528836/', '521713938098528836'],
    ['https://www.pinterest.com/pin/1109433689594637913/sent/?invite_code=c4df&sender=1151795810859058468&sfo=1', '1109433689594637913'],
    ['https://uk.pinterest.com/pin/521713938098528836/', '521713938098528836'],
    ['https://www.pinterest.co.uk/pin/521713938098528836/', '521713938098528836'],
    ['https://pin.it/53posxf7Z', null],
    ['https://www.pinterest.com/someone/soups/', null],
    ['https://www.pinterest.com/', null],
    ['https://example.com/pin/452611831329517145/', null],
    ['not a url', null],
  ];
  for (const [url, id] of cases) assertEquals(extractPinterestId(url), id, url);
});

Deno.test('isPinterestShortLink is true for pin.it and its redirect hop only', () => {
  assertEquals(isPinterestShortLink('https://pin.it/53posxf7Z'), true);
  assertEquals(isPinterestShortLink('https://api.pinterest.com/url_shortener/53posxf7Z/redirect/'), true);
  assertEquals(isPinterestShortLink('https://www.pinterest.com/pin/452611831329517145/'), false);
  assertEquals(isPinterestShortLink('https://example.com/url_shortener/x/'), false);
});

Deno.test('the canonical pin URL drops the sharer and the region', () => {
  assertEquals(canonicalPinterestUrl('521713938098528836'), 'https://www.pinterest.com/pin/521713938098528836/');
});

Deno.test('recipeUrlsMatch compares pins by id, across shapes', () => {
  const saved = 'https://www.pinterest.com/pin/521713938098528836/';
  assertEquals(
    recipeUrlsMatch('https://uk.pinterest.com/pin/one-pot-toblerone-cheesecake--521713938098528836/', null, saved, 'pinterest'),
    true,
  );
  assertEquals(recipeUrlsMatch('https://www.pinterest.com/pin/1/', '521713938098528836', saved, 'pinterest'), true);
  assertEquals(recipeUrlsMatch('https://www.pinterest.com/pin/452611831329517145/', null, saved, 'pinterest'), false);
  // A pin never matches a saved web recipe from the site it links to.
  assertEquals(
    recipeUrlsMatch(saved, '521713938098528836', 'https://pinchofyum.com/tortellini-soup', 'web'),
    false,
  );
});
