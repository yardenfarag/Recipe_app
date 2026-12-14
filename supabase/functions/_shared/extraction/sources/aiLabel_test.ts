// npx deno test -A --no-lock supabase/functions/_shared/extraction/sources/aiLabel_test.ts
//
// "Made with AI" (PIN-227): the label each platform puts on a post. The shapes are from real posts, 2026-12-14.

import { assertEquals } from 'jsr:@std/assert@1';

import { hasInstagramAiLabel } from './instagram.ts';
import { fetchTikTokMeta, hasTikTokAiLabel } from './tiktok.ts';
import { fetchYouTubeMeta, saysMadeWithAi } from './youtube.ts';

const section = (helpPage: string, header: string) =>
  JSON.stringify({
    engagementPanels: [{
      engagementPanelSectionListRenderer: {
        content: {
          structuredDescriptionContentRenderer: {
            items: [{
              howThisWasMadeSectionViewModel: {
                sectionTitle: { content: 'How this was made' },
                bodyHeader: { content: header },
                bodyText: {
                  commandRuns: [{
                    onTap: { innertubeCommand: { urlEndpoint: { url: `//support.google.com/youtube/answer/${helpPage}?hl=en` } } },
                  }],
                },
              },
            }],
          },
        },
      },
    }],
  });
const MADE_WITH_AI = section('15447836', 'Made with AI');
const AUTO_DUBBED = section('15569972', 'Auto-dubbed');

async function withFetch<T>(route: (url: string) => Response | Promise<Response>, run: () => Promise<T>): Promise<T> {
  const real = globalThis.fetch;
  const key = Deno.env.get('SCRAPECREATORS_API_KEY');
  const youTubeKey = Deno.env.get('YOUTUBE_API_KEY');
  Deno.env.set('SCRAPECREATORS_API_KEY', 'test');
  Deno.env.delete('YOUTUBE_API_KEY');
  globalThis.fetch = (async (input: string | URL | Request) =>
    await route(input instanceof Request ? input.url : String(input))) as typeof fetch;
  try {
    return await run();
  } finally {
    globalThis.fetch = real;
    if (key === undefined) Deno.env.delete('SCRAPECREATORS_API_KEY');
    else Deno.env.set('SCRAPECREATORS_API_KEY', key);
    if (youTubeKey !== undefined) Deno.env.set('YOUTUBE_API_KEY', youTubeKey);
  }
}

Deno.test('TikTok: labelled by the creator or by TikTok, not when the label is none or missing', () => {
  assertEquals(hasTikTokAiLabel({ aigc_info: { aigc_label_type: 1, created_by_ai: true } }), true);
  assertEquals(hasTikTokAiLabel({ aigc_info: { aigc_label_type: 2, created_by_ai: true } }), true);
  assertEquals(hasTikTokAiLabel({ aigc_info: { aigc_label_type: 0, created_by_ai: false } }), false);
  assertEquals(hasTikTokAiLabel({}), false);
});

Deno.test('TikTok: the post is asked for untrimmed, because trimming drops the label', async () => {
  const asked: string[] = [];
  const meta = await withFetch((url) => {
    asked.push(url);
    return Response.json(
      url.includes('/comments') ? { comments: [] } : { aweme_detail: { aweme_id: '1', desc: 'Soup', aigc_info: { aigc_label_type: 2 } } },
    );
  }, () => fetchTikTokMeta('https://www.tiktok.com/@a/video/1'));
  assertEquals(meta.aiLabel, 'tiktok');
  assertEquals(asked.some((url) => url.includes('/v2/tiktok/video?') && url.includes('trim=')), false);
});

Deno.test('Instagram: ai_label_info is an object on a labelled post and null on others', () => {
  assertEquals(hasInstagramAiLabel({ ai_label_info: { attribution_label_text: 'AI content' } }), true);
  assertEquals(hasInstagramAiLabel({ ai_label_info: null }), false);
  assertEquals(hasInstagramAiLabel({}), false);
});

Deno.test('YouTube: "Made with AI" counts, "Auto-dubbed" in the same section does not', () => {
  assertEquals(saysMadeWithAi(MADE_WITH_AI), true);
  assertEquals(saysMadeWithAi(AUTO_DUBBED), false);
  assertEquals(saysMadeWithAi('{}'), false);
});

Deno.test('YouTube: the label is on the meta, and an import goes on without it when YouTube refuses', async () => {
  const youTube = (next: () => Response) => (url: string) =>
    url.includes('/youtubei/v1/next')
      ? next()
      : url.includes('/youtubei/v1/player')
      ? Response.json({ videoDetails: { lengthSeconds: '60' } })
      : Response.json({ transcript: null });
  const read = (next: () => Response) => withFetch(youTube(next), () => fetchYouTubeMeta('h12wEYx45ws'));

  assertEquals((await read(() => new Response(MADE_WITH_AI))).aiLabel, 'youtube');
  assertEquals((await read(() => new Response(AUTO_DUBBED))).aiLabel, undefined);
  const refused = await read(() => new Response(MADE_WITH_AI, { status: 429 }));
  assertEquals([refused.aiLabel, refused.durationSeconds], [undefined, 60]);
  const broken = await read(() => {
    throw new TypeError('connection reset');
  });
  assertEquals([broken.aiLabel, broken.durationSeconds], [undefined, 60]);
});
