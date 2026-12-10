// npx deno test -A --no-lock supabase/functions/_shared/extraction/imageLink_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import { imageLinkAsPhoto, isImageLink } from './imageLink.ts';

Deno.test('isImageLink: a picture file name, whatever the query', () => {
  assertEquals(
    isImageLink('https://cdn.example.com/wp-content/uploads/2024/03/carrots-scaled.jpg?strip=all'),
    true,
  );
  assertEquals(isImageLink('https://example.com/a/dish.JPEG'), true);
  assertEquals(isImageLink('https://example.com/dish.png'), true);
  assertEquals(isImageLink('https://example.com/dish.webp#top'), true);
});

Deno.test('isImageLink: pages and other files are not pictures', () => {
  assertEquals(isImageLink('https://example.com/recipes/carrots'), false);
  assertEquals(isImageLink('https://example.com/recipe.html'), false);
  assertEquals(isImageLink('https://example.com/recipe.pdf'), false);
  assertEquals(isImageLink('https://example.com/page?img=dish.jpg'), false);
  assertEquals(isImageLink('ftp://example.com/dish.jpg'), false);
  assertEquals(isImageLink('not a link.jpg'), false);
});

Deno.test('imageLinkAsPhoto: loads the picture of an image link', async () => {
  const asked: string[] = [];
  const picture = await imageLinkAsPhoto('https://example.com/dish.jpg', (opts) => {
    asked.push(opts.sourceUrl);
    return Promise.resolve({ base64: 'AAAA', mimeType: 'image/jpeg' });
  });
  assertEquals(picture, { base64: 'AAAA', mimeType: 'image/jpeg' });
  assertEquals(asked, ['https://example.com/dish.jpg']);
});

Deno.test('imageLinkAsPhoto: a page is not fetched, and a failed load is null', async () => {
  let fetched = 0;
  const fetchImage = () => {
    fetched++;
    return Promise.resolve(null);
  };
  assertEquals(await imageLinkAsPhoto('https://example.com/recipes/carrots', fetchImage), null);
  assertEquals(fetched, 0);
  assertEquals(await imageLinkAsPhoto('https://example.com/dish.png', fetchImage), null);
  assertEquals(fetched, 1);
});
