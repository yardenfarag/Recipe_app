// npx deno test -A --no-lock supabase/functions/_shared/extraction/sources/instagramSlides_test.ts

import { assertEquals } from 'jsr:@std/assert@1';

import { extractInstagramSlides } from './instagram.ts';

const CDN = 'https://scontent.cdninstagram.com/v/t51';

Deno.test('a GraphQL carousel: every picture in order, its videos left out', () => {
  const media = {
    __typename: 'XDTGraphSidecar',
    display_url: `${CDN}/cover.jpg`,
    edge_sidecar_to_children: {
      edges: [
        { node: { __typename: 'XDTGraphImage', is_video: false, display_url: `${CDN}/1.jpg` } },
        { node: { __typename: 'XDTGraphVideo', is_video: true, display_url: `${CDN}/2.jpg`, video_url: `${CDN}/2.mp4` } },
        { node: { __typename: 'XDTGraphImage', is_video: false, display_url: `${CDN}/3.jpg` } },
      ],
    },
  };
  assertEquals(extractInstagramSlides(media), [`${CDN}/1.jpg`, `${CDN}/3.jpg`]);
});

Deno.test('a v1 carousel: the largest version of each picture', () => {
  const media = {
    media_type: 8,
    carousel_media: [
      {
        media_type: 1,
        image_versions2: {
          candidates: [
            { url: `${CDN}/1-320.jpg`, width: 320 },
            { url: `${CDN}/1-1080.jpg`, width: 1080 },
          ],
        },
      },
      { media_type: 2, video_versions: [{ url: `${CDN}/2.mp4` }], image_versions2: { candidates: [{ url: `${CDN}/2.jpg` }] } },
      { media_type: 1, image_versions2: { candidates: [{ url: `${CDN}/3-1080.jpg`, width: 1080 }] } },
    ],
  };
  assertEquals(extractInstagramSlides(media), [`${CDN}/1-1080.jpg`, `${CDN}/3-1080.jpg`]);
});

Deno.test('a single-photo post is one slide; a reel has none', () => {
  assertEquals(extractInstagramSlides({ __typename: 'XDTGraphImage', is_video: false, display_url: `${CDN}/p.jpg` }), [
    `${CDN}/p.jpg`,
  ]);
  assertEquals(
    extractInstagramSlides({
      __typename: 'XDTGraphVideo',
      is_video: true,
      product_type: 'clips',
      display_url: `${CDN}/cover.jpg`,
      video_url: `${CDN}/v.mp4`,
    }),
    [],
  );
});
