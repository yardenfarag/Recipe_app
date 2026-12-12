// npx deno test -A --no-lock supabase/functions/_shared/extraction/sources/instagramShareLink_test.ts
import { assertEquals } from 'jsr:@std/assert@1';

import { extractInstagramId, isInstagramShareLink } from '../platform.ts';
import { resolveInstagramShareLink } from './instagram.ts';

const SHARE = 'https://www.instagram.com/share/BAPMx33TtR';
const REEL = 'https://www.instagram.com/reel/Df2WZl3uoER/';

/** Answers each URL with a redirect to its entry, or a 200 page when it has none. */
function redirects(map: Record<string, string>) {
  const calls: string[] = [];
  const fetchImpl = (input: string) => {
    calls.push(input);
    const location = map[input];
    return Promise.resolve(
      location ? new Response(null, { status: 302, headers: { location } }) : new Response('<html>', { status: 200 }),
    );
  };
  return { calls, fetchImpl };
}

Deno.test("a share link's code is never read as a post's shortcode", () => {
  for (const link of [SHARE, 'https://instagram.com/share/reel/BAPMx33TtR', 'https://www.instagram.com/share/p/BAPMx33TtR/']) {
    assertEquals(extractInstagramId(link), null, link);
    assertEquals(isInstagramShareLink(link), true, link);
  }
  assertEquals(isInstagramShareLink(REEL), false);
  assertEquals(isInstagramShareLink('https://www.facebook.com/share/r/1HYN8d6iBk/'), false);
});

Deno.test('a share link resolves to the clean reel URL, through the www redirect', async () => {
  const { calls, fetchImpl } = redirects({
    'https://instagram.com/share/BAPMx33TtR': SHARE,
    [SHARE]: `${REEL}?hvrq=abc%3D%3D`,
  });
  assertEquals(await resolveInstagramShareLink('https://instagram.com/share/BAPMx33TtR', fetchImpl), REEL);
  assertEquals(calls.length, 2);
});

Deno.test('a share link to a post keeps the post path', async () => {
  const { fetchImpl } = redirects({ [SHARE]: '/p/C9NM7x_sM-H/?igsh=x' });
  assertEquals(await resolveInstagramShareLink(SHARE, fetchImpl), 'https://www.instagram.com/p/C9NM7x_sM-H/');
});

Deno.test('a share link that names no post comes back unchanged', async () => {
  for (
    const target of [
      undefined, // unknown code: a page, no redirect
      'https://www.instagram.com/some.chef/',
      'https://www.instagram.com/accounts/login/?next=x',
      'https://evil.example/reel/Df2WZl3uoER/',
      SHARE, // a loop
    ]
  ) {
    const { fetchImpl } = redirects(target ? { [SHARE]: target } : {});
    assertEquals(await resolveInstagramShareLink(SHARE, fetchImpl), SHARE, target);
  }
  assertEquals(await resolveInstagramShareLink(SHARE, () => Promise.reject(new Error('boom'))), SHARE);
});

Deno.test('links that are not Instagram share links are not fetched', async () => {
  const { calls, fetchImpl } = redirects({});
  for (const link of [REEL, 'https://example.com/share/abc']) {
    assertEquals(await resolveInstagramShareLink(link, fetchImpl), link);
  }
  assertEquals(calls, []);
});
