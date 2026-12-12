// npx deno test -A --no-lock supabase/functions/_shared/extraction/rejectedLink_test.ts
import { assertEquals } from 'jsr:@std/assert@1';

import { linkShape } from './rejectedLink.ts';

Deno.test('linkShape keeps the kind of link and hides names, codes and the query', () => {
  const cases: Array<[string, string]> = [
    ['https://www.instagram.com/share/BAPMx33TtR?igsh=abc', 'instagram.com/share/…'],
    ['https://www.instagram.com/some.chef/', 'instagram.com/…'],
    ['https://www.youtube.com/@chef/shorts', 'youtube.com/…/shorts'],
    ['https://pin.it/53posxf7Z', 'pin.it/…'],
    ['not a link', 'unreadable'],
  ];
  for (const [url, shape] of cases) assertEquals(linkShape(url), shape, url);
});
